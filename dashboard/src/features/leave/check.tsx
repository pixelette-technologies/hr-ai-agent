import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { actorFromSession, type Actor } from "../../shell/actor";
import { endPool, query, withTransaction } from "../../shell/db";
import { readWorkingEmployees } from "../../shell/employees";
import { LeaveBalanceForm } from "./balance-form";
import { LeaveBalanceList, LeaveBalanceNote } from "./balance-list";
import {
  applyLeaveBalance,
  LeaveBalanceForbiddenError,
  LeaveBalanceInputError,
  LeaveBalanceNotFoundError,
  listLeaveBalances,
  saveLeaveBalance,
} from "./balances";
import { LeaveFileForm, LeaveMoveForm } from "./request-forms";
import { LeaveRequestDetail, LeaveRequestList } from "./request-list";
import { listLeaveRequests, type LeaveRequest } from "./requests";
import {
  applyFileLeave,
  applyMoveLeave,
  fileLeaveRequest,
  LeaveRequestForbiddenError,
  LeaveRequestInputError,
  LeaveRequestNotFoundError,
  leaveMovesFor,
  moveLeaveRequest,
} from "./workflow";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  const text = readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eq = line.indexOf("=");
    if (eq === -1) {
      continue;
    }
    const key = line.slice(0, eq);
    if (process.env[key] === undefined) {
      process.env[key] = line.slice(eq + 1);
    }
  }
}

type BalanceSnapshot = {
  sick_days: string;
  casual_days: string;
  annual_days: string;
  paternity_days: string;
  probation: boolean;
} | null;

async function balanceSnapshot(employeeId: string): Promise<BalanceSnapshot> {
  const result = await query<{
    sick_days: string;
    casual_days: string;
    annual_days: string;
    paternity_days: string;
    probation: boolean;
  }>(
    `select
       sick_days::text as sick_days,
       casual_days::text as casual_days,
       annual_days::text as annual_days,
       paternity_days::text as paternity_days,
       probation
     from leave_balances
     where employee_id = $1::bigint`,
    [employeeId],
  );
  return result.rows[0] ?? null;
}

async function countOf(table: "leave_requests" | "leave_balances" | "audit_log"): Promise<number> {
  const result = await query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return Number(result.rows[0]?.n ?? 0);
}

function unnamed(role: Actor["role"]): Actor {
  return {
    id: `${role.toLowerCase()}@example.com`,
    email: `${role.toLowerCase()}@example.com`,
    role,
    changeDirectory: true,
    correctAttendance: true,
    editLeaveBalances: false,
  };
}

async function main(): Promise<void> {
  loadEnvFile();

  const requestsBefore = await countOf("leave_requests");
  const balancesBefore = await countOf("leave_balances");
  const auditBefore = await countOf("audit_log");

  const listed = await listLeaveRequests();
  const oracle = await query<{
    id: string;
    employee_id: string;
    employee_name: string;
    leave_type: string;
    starts_on: string;
    ends_on: string;
    status: string;
    manager_id: string | null;
    manager_name: string | null;
    manager_note: string | null;
    hr_note: string | null;
  }>(
    `select
       r.id::text as id,
       r.employee_id::text as employee_id,
       e.full_name as employee_name,
       r.leave_type,
       r.starts_on::text as starts_on,
       r.ends_on::text as ends_on,
       r.status,
       r.manager_id::text as manager_id,
       m.full_name as manager_name,
       r.manager_note,
       r.hr_note
     from leave_requests r
     join employees e on e.id = r.employee_id
     left join employees m on m.id = r.manager_id
     order by r.id`,
  );
  assert(listed.length === oracle.rows.length, "leave request count does not match Neon");
  oracle.rows.forEach((row, index) => {
    const item = listed[index];
    assert(item !== undefined, "leave request row missing");
    assert(item.id === row.id, "leave request id does not match Neon");
    assert(item.employeeId === row.employee_id, "leave request employee does not match Neon");
    assert(item.employeeName === row.employee_name, "leave request employee name does not match Neon");
    assert(item.leaveType === row.leave_type, "leave request type does not match Neon");
    assert(item.startsOn === row.starts_on, "leave request start does not match Neon");
    assert(item.endsOn === row.ends_on, "leave request end does not match Neon");
    assert(item.status === row.status, "leave request status does not match Neon");
    assert(item.managerId === row.manager_id, "leave request manager does not match Neon");
    assert(item.managerName === row.manager_name, "leave request manager name does not match Neon");
    assert(item.managerNote === row.manager_note, "manager note does not match Neon");
    assert(item.hrNote === row.hr_note, "hr note does not match Neon");
  });

  const requestHtml = renderToStaticMarkup(<LeaveRequestList requests={listed} />);
  if (listed.length === 0) {
    assert(requestHtml.includes("No leave requests."), "empty leave list has no empty state");
  }
  for (const request of listed) {
    assert(
      requestHtml.includes(`data-employee-id="${request.employeeId}"`),
      "leave list is missing the employee",
    );
    assert(
      requestHtml.includes(`(id ${request.employeeId})`),
      "leave list is missing the employee id",
    );
    assert(
      requestHtml.includes(`data-type="${request.leaveType}"`),
      "leave list is missing the type",
    );
    assert(
      requestHtml.includes(`${request.startsOn} to ${request.endsOn}`),
      "leave list is missing the dates",
    );
    assert(
      requestHtml.includes(`data-status="${request.status}"`),
      "leave list is missing the status",
    );
    if (request.managerId) {
      assert(
        requestHtml.includes(`data-manager-id="${request.managerId}"`),
        "leave list is missing the manager",
      );
    } else {
      assert(requestHtml.includes(">None<"), "a null manager was replaced");
    }
  }

  const fixture: LeaveRequest = {
    id: "1",
    employeeId: "7",
    employeeName: "Example Person",
    leaveType: "sick",
    startsOn: "2026-12-01",
    endsOn: "2026-12-02",
    status: "pending_manager",
    managerId: null,
    managerName: null,
    managerNote: "manager note text",
    hrNote: "hr note text",
  };
  const fixtureHtml = renderToStaticMarkup(<LeaveRequestList requests={[fixture]} />);
  assert(fixtureHtml.includes("Example Person"), "fixture employee missing");
  assert(fixtureHtml.includes("(id 7)"), "fixture employee id missing");
  assert(fixtureHtml.includes('data-type="sick"'), "fixture type missing");
  assert(fixtureHtml.includes("2026-12-01 to 2026-12-02"), "fixture dates missing");
  assert(fixtureHtml.includes('data-status="pending_manager"'), "fixture status missing");
  assert(fixtureHtml.includes(">None<"), "fixture manager missing");
  assert(!fixtureHtml.includes("File a request"), "request list offers filing");
  assert(!fixtureHtml.includes("Approve"), "request list offers approval");

  const detailHtml = renderToStaticMarkup(<LeaveRequestDetail request={fixture} />);
  assert(detailHtml.includes("Example Person (id 7)"), "detail employee missing");
  assert(detailHtml.includes("Manager note"), "detail manager note label missing");
  assert(detailHtml.includes("manager note text"), "fixture manager note missing");
  assert(detailHtml.includes("HR note"), "detail hr note label missing");
  assert(detailHtml.includes("hr note text"), "fixture hr note missing");
  assert(detailHtml.includes("None"), "detail null manager missing");

  const fileHtml = renderToStaticMarkup(
    <LeaveFileForm
      action={async () => ({ ok: true })}
      employees={[{ id: "7", fullName: "Example Person" }]}
      leaveTypes={["sick", "casual", "emergency", "other"]}
    />,
  );
  assert(fileHtml.includes("File request"), "file form has no submit");
  assert(fileHtml.includes("sick"), "file form dropped a leave type");
  assert(fileHtml.includes("casual"), "file form dropped a leave type");
  assert(fileHtml.includes("emergency"), "file form dropped a leave type");
  assert(fileHtml.includes("other"), "file form dropped a leave type");
  assert(!fileHtml.includes('name="status"'), "file form asks for a status");
  assert(!fileHtml.includes("mailto:"), "file form sends email");
  assert(!fileHtml.toLowerCase().includes("slack"), "file form uses slack");
  assert(!fileHtml.includes("Approve"), "file form approves the request");

  const managerStepHtml = renderToStaticMarkup(
    <LeaveMoveForm
      action={async () => ({ ok: true })}
      choices={[
        { value: "send_to_hr", label: "Send to HR" },
        { value: "reject", label: "Reject" },
        { value: "cancel", label: "Cancel" },
      ]}
      employeeLabel="Example Person (id 7)"
      requestId="4"
    />,
  );
  assert(managerStepHtml.includes("Send to HR"), "manager step is missing");
  assert(!managerStepHtml.includes("Approve"), "manager step can approve");
  assert(
    managerStepHtml.includes("A rejection needs a typed reason."),
    "move form does not require a typed rejection reason",
  );
  assert(!managerStepHtml.includes("mailto:"), "move form sends email");

  const leavePage = readFileSync(
    fileURLToPath(new URL("../../app/leave/page.tsx", import.meta.url)),
    "utf8",
  );
  const balancesPage = readFileSync(
    fileURLToPath(new URL("../../app/leave/balances/page.tsx", import.meta.url)),
    "utf8",
  );
  const screenSource = readFileSync(
    fileURLToPath(new URL("./requests-screen.tsx", import.meta.url)),
    "utf8",
  );
  const balanceListSource = readFileSync(
    fileURLToPath(new URL("./balance-list.tsx", import.meta.url)),
    "utf8",
  );
  assert(leavePage.includes("LeaveRequestsScreen"), "leave page dropped the request screen");
  assert(
    balancesPage.includes('redirect("/leave?view=balances")'),
    "balances route does not redirect to /leave?view=balances",
  );
  for (const piece of ["LeaveRequestList", "LeaveFileForm", "LeaveMoveForm", "LeaveBalanceList"]) {
    assert(screenSource.includes(piece), `leave page dropped ${piece}`);
  }
  assert(!screenSource.includes("Approve"), "leave screen offers approval outside the move choices");
  assert(screenSource.includes('id="balances"'), "balances anchor is missing");
  assert(balanceListSource.includes("LeaveBalanceNote"), "balance note helper is missing");

  const balanceTableHtml = renderToStaticMarkup(
    <LeaveBalanceList
      balances={[
        {
          employeeId: "7",
          employeeName: "Example Person",
          sickDays: "4.50",
          casualDays: "6.00",
          annualDays: "14.00",
          paternityDays: "5.00",
          probation: false,
        },
      ]}
    />,
  );
  assert(balanceTableHtml.includes("Example Person"), "balance table missing employee");
  assert(balanceTableHtml.includes("14.00"), "balance table missing annual days");
  assert(!balanceTableHtml.includes("Save days"), "balance table embeds the edit form");

  const noteHtml = renderToStaticMarkup(<LeaveBalanceNote />);
  assert(
    noteHtml.includes("Starting settings, not confirmed policy."),
    "balance screen is missing the stored-settings line",
  );
  assert(!noteHtml.includes("signed-off"), "balance screen calls the numbers signed off");
  assert(!noteHtml.includes("sick 2"), "balance screen applies the probation sick default");
  assert(!noteHtml.includes("casual 1"), "balance screen applies the probation casual default");

  const formHtml = renderToStaticMarkup(
    <LeaveBalanceForm
      balance={{
        employeeId: "7",
        employeeName: "Example Person",
        sickDays: "4.50",
        casualDays: "6.00",
        annualDays: "14.00",
        paternityDays: "5.00",
        probation: true,
      }}
      daysAction={async () => ({ ok: true })}
      probationAction={async () => ({ ok: true })}
    />,
  );
  const probationForm = formHtml.match(/id="leave-probation-form-7"[\s\S]*?<\/form>/)?.[0];
  const daysForm = formHtml.match(/id="leave-days-form-7"[\s\S]*?<\/form>/)?.[0];
  assert(probationForm, "probation form missing");
  assert(daysForm, "days form missing");
  assert(probationForm.includes("Save probation"), "probation toggle missing");
  assert(!probationForm.includes("sickDays"), "probation save also posts sick days");
  assert(!probationForm.includes("casualDays"), "probation save also posts casual days");
  assert(!probationForm.includes("annualDays"), "probation save also posts annual days");
  assert(!probationForm.includes("paternityDays"), "probation save also posts paternity days");
  assert(daysForm.includes("4.50"), "stored sick days missing");
  assert(daysForm.includes("6.00"), "stored casual days missing");
  assert(daysForm.includes("14.00"), "stored annual days missing");
  assert(daysForm.includes("5.00"), "stored paternity days missing");
  assert(!daysForm.includes('name="probation"'), "days save also posts probation");

  const listedBalances = await listLeaveBalances();
  const balanceOracle = await query<{ n: number }>(
    `select count(*)::int as n
     from leave_balances b
     join employees e on e.id = b.employee_id
     where e.deleted_at is null`,
  );
  assert(
    listedBalances.length === Number(balanceOracle.rows[0]?.n ?? 0),
    "leave balance count does not match Neon",
  );

  const people = await readWorkingEmployees();
  assert(people.length > 0, "no working employee for the balance check");
  const employeeId = people[0].id;
  const hr = actorFromSession("hr@pixelette.tech");
  const beforeBalance = await balanceSnapshot(employeeId);

  for (const actor of [unnamed("HR"), unnamed("EMPLOYEE"), unnamed("ADMIN")]) {
    let rejected = false;
    try {
      await saveLeaveBalance(actor, { employeeId, probation: true });
    } catch (error) {
      rejected = error instanceof LeaveBalanceForbiddenError;
    }
    assert(rejected, "an actor without leave-balance edit was accepted");
  }

  let invalid = false;
  try {
    await saveLeaveBalance(hr, {
      employeeId,
      sickDays: "nope",
      casualDays: "1",
      annualDays: "14",
      paternityDays: "5",
    });
  } catch (error) {
    invalid = error instanceof LeaveBalanceInputError;
  }
  assert(invalid, "a bad day count was accepted");

  let missing = false;
  try {
    await saveLeaveBalance(hr, { employeeId: "999999999", probation: true });
  } catch (error) {
    missing = error instanceof LeaveBalanceNotFoundError;
  }
  assert(missing, "a missing balance was created");

  try {
    await withTransaction(async () => {
      await query(
        `insert into leave_balances (
           employee_id, sick_days, casual_days, annual_days, paternity_days, probation
         )
         values ($1::bigint, 4.50, 6.00, 14.00, 5.00, false)
         on conflict (employee_id) do update
         set sick_days = excluded.sick_days,
             casual_days = excluded.casual_days,
             annual_days = excluded.annual_days,
             paternity_days = excluded.paternity_days,
             probation = excluded.probation,
             updated_at = now()`,
        [employeeId],
      );
      for (const actor of [unnamed("HR"), unnamed("EMPLOYEE")]) {
        let rejected = false;
        try {
          await applyLeaveBalance(actor, { employeeId, probation: true });
        } catch (error) {
          rejected = error instanceof LeaveBalanceForbiddenError;
        }
        assert(rejected, "an unnamed actor wrote a balance inside the check");
      }
      const auditAtStart = await countOf("audit_log");
      const toggled = await applyLeaveBalance(hr, { employeeId, probation: true });
      const flags = await query<{
        sick_same: boolean;
        casual_same: boolean;
        annual_same: boolean;
        paternity_same: boolean;
        probation: boolean;
      }>(
        `select
           sick_days = 4.50::numeric as sick_same,
           casual_days = 6.00::numeric as casual_same,
           annual_days = 14.00::numeric as annual_same,
           paternity_days = 5.00::numeric as paternity_same,
           probation
         from leave_balances
         where employee_id = $1::bigint`,
        [employeeId],
      );
      const flag = flags.rows[0];
      assert(flag?.sick_same === true, "probation save changed sick days");
      assert(flag?.casual_same === true, "probation save changed casual days");
      assert(flag?.annual_same === true, "probation save changed annual days");
      assert(flag?.paternity_same === true, "probation save changed paternity days");
      assert(flag?.probation === true, "probation save did not store the flag");
      assert(Number(toggled.sickDays) === 4.5, "returned sick days changed");
      assert(Number(toggled.casualDays) === 6, "returned casual days changed");
      assert(Number(toggled.annualDays) === 14, "returned annual days changed");
      assert(Number(toggled.paternityDays) === 5, "returned paternity days changed");
      assert(toggled.probation === true, "returned probation flag was not saved");
      const daysSaved = await applyLeaveBalance(hr, {
        employeeId,
        sickDays: "5.25",
        casualDays: "7",
        annualDays: "12",
        paternityDays: "4",
      });
      const afterDays = await query<{
        probation: boolean;
        sick_same: boolean;
        casual_same: boolean;
        annual_same: boolean;
        paternity_same: boolean;
      }>(
        `select
           probation,
           sick_days = 5.25::numeric as sick_same,
           casual_days = 7::numeric as casual_same,
           annual_days = 12::numeric as annual_same,
           paternity_days = 4::numeric as paternity_same
         from leave_balances
         where employee_id = $1::bigint`,
        [employeeId],
      );
      assert(afterDays.rows[0]?.probation === true, "day save changed probation");
      assert(afterDays.rows[0]?.sick_same === true, "day save missed sick days");
      assert(afterDays.rows[0]?.casual_same === true, "day save missed casual days");
      assert(afterDays.rows[0]?.annual_same === true, "day save missed annual days");
      assert(afterDays.rows[0]?.paternity_same === true, "day save missed paternity days");
      assert(daysSaved.probation === true, "day save returned a different probation flag");
      assert((await countOf("audit_log")) === auditAtStart + 2, "balance saves skipped audit");
      throw new Error("rollback leave check");
    });
    throw new Error("balance check committed");
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "rollback leave check") {
      throw error;
    }
  }

  assert(
    JSON.stringify(await balanceSnapshot(employeeId)) === JSON.stringify(beforeBalance),
    "balance check left a row changed",
  );

  const employeeShapedOfficer: Actor = {
    id: "hr@pixelette.tech",
    email: "hr@pixelette.tech",
    role: "EMPLOYEE",
    changeDirectory: false,
    correctAttendance: false,
    editLeaveBalances: false,
  };
  const officerWithoutBalanceFlag: Actor = {
    id: "hr@pixelette.tech",
    email: "hr@pixelette.tech",
    role: "HR",
    changeDirectory: false,
    correctAttendance: false,
    editLeaveBalances: false,
  };
  const admin = actorFromSession("admin@pixelette.tech");
  for (const actor of [unnamed("HR"), unnamed("EMPLOYEE"), unnamed("ADMIN"), employeeShapedOfficer]) {
    let rejected = false;
    try {
      await fileLeaveRequest(actor, {
        employeeId,
        leaveType: "sick",
        startsOn: "2026-12-01",
        endsOn: "2026-12-02",
      });
    } catch (error) {
      rejected = error instanceof LeaveRequestForbiddenError;
    }
    assert(rejected, "an actor who was not named filed leave");
  }
  let missingMove = false;
  try {
    await moveLeaveRequest(hr, { requestId: "999999999", move: "approve" });
  } catch (error) {
    missingMove = error instanceof LeaveRequestNotFoundError;
  }
  assert(missingMove, "a missing leave request was moved");

  const nullManagerMoves = leaveMovesFor(hr, { status: "pending_manager", managerId: null }, null);
  assert(nullManagerMoves.includes("send_to_hr"), "a null manager blocks the named accounts");
  assert(!nullManagerMoves.includes("approve"), "the manager step can approve");
  assert(
    leaveMovesFor(hr, { status: "pending_manager", managerId: "5" }, null).length === 0,
    "a named account took a manager's step",
  );
  assert(
    leaveMovesFor(unnamed("EMPLOYEE"), { status: "pending_hr", managerId: null }, null).includes(
      "approve",
    ) === false,
    "an employee can approve leave",
  );
  assert(
    leaveMovesFor(hr, { status: "pending_hr", managerId: "5" }, null).includes("approve"),
    "HR cannot finish a request that reached HR",
  );

  const managerEmployeeId = people[1]?.id ?? employeeId;
  try {
    await withTransaction(async () => {
      const directoryManager = await query<{ manager_id: string | null }>(
        `select manager_id::text as manager_id from employees where id = $1::bigint`,
        [employeeId],
      );
      const filed = await applyFileLeave(hr, {
        employeeId,
        leaveType: "sick",
        startsOn: "2026-12-01",
        endsOn: "2026-12-02",
      });
      assert(filed.status === "pending_manager", "filing approved the request");
      assert(
        filed.managerId === (directoryManager.rows[0]?.manager_id ?? null),
        "filing replaced the employee manager",
      );
      await query(`update leave_requests set manager_id = null where id = $1::bigint`, [filed.id]);
      let jumped = false;
      try {
        await applyMoveLeave(hr, { requestId: filed.id, move: "approve" });
      } catch (error) {
        jumped = error instanceof LeaveRequestForbiddenError;
      }
      assert(jumped, "approve skipped the manager step");
      const sent = await applyMoveLeave(hr, {
        requestId: filed.id,
        move: "send_to_hr",
        note: "manager ok",
      });
      assert(sent.status === "pending_hr", "send to HR stored another status");
      assert(sent.managerNote === "manager ok", "manager note was not stored");
      assert(sent.hrNote === null, "the manager step wrote the HR note");
      for (const actor of [unnamed("EMPLOYEE"), employeeShapedOfficer]) {
        let rejected = false;
        try {
          await applyMoveLeave(actor, { requestId: filed.id, move: "approve" });
        } catch (error) {
          rejected = error instanceof LeaveRequestForbiddenError;
        }
        assert(rejected, "an employee approved leave");
      }
      const sickBefore = await query<{ sick_days: string }>(
        `select sick_days::text as sick_days from leave_balances where employee_id = $1::bigint`,
        [employeeId],
      );
      assert(sickBefore.rows[0], "approve needs a leave balance row");
      const approved = await applyMoveLeave(hr, {
        requestId: filed.id,
        move: "approve",
        note: "hr ok",
      });
      assert(approved.status === "approved", "HR approval did not store approved");
      assert(approved.managerNote === "manager ok", "approval rewrote the manager note");
      assert(approved.hrNote === "hr ok", "HR note was not stored");
      const sickAfter = await query<{ sick_days: string }>(
        `select sick_days::text as sick_days from leave_balances where employee_id = $1::bigint`,
        [employeeId],
      );
      assert(
        Number(sickAfter.rows[0]?.sick_days) === Number(sickBefore.rows[0]?.sick_days) - 2,
        "sick approve did not deduct two weekdays",
      );
      let closed = false;
      try {
        await applyMoveLeave(hr, { requestId: filed.id, move: "cancel" });
      } catch (error) {
        closed = error instanceof LeaveRequestForbiddenError;
      }
      assert(closed, "an approved request was cancelled");

      const rejectedRequest = await applyFileLeave(admin, {
        employeeId,
        leaveType: "casual",
        startsOn: "2026-12-03",
        endsOn: "2026-12-03",
      });
      await query(`update leave_requests set manager_id = null where id = $1::bigint`, [
        rejectedRequest.id,
      ]);
      const rejectedMove = await applyMoveLeave(admin, {
        requestId: rejectedRequest.id,
        move: "reject",
        note: "no",
      });
      assert(rejectedMove.status === "rejected", "manager reject stored another status");
      assert(rejectedMove.managerNote === "no", "reject skipped the manager note");
      assert(rejectedMove.hrNote === null, "manager reject wrote the HR note");

      const reasonless = await applyFileLeave(admin, {
        employeeId,
        leaveType: "other",
        startsOn: "2026-12-08",
        endsOn: "2026-12-08",
      });
      await query(`update leave_requests set manager_id = null where id = $1::bigint`, [
        reasonless.id,
      ]);
      let missingReason = false;
      try {
        await applyMoveLeave(admin, {
          requestId: reasonless.id,
          move: "reject",
          note: "  ",
        });
      } catch (error) {
        missingReason =
          error instanceof LeaveRequestInputError &&
          error.message === "A rejection needs a typed reason.";
      }
      assert(missingReason, "a rejection without a typed reason was stored");
      const reasonlessRow = await query<{ status: string }>(
        `select status from leave_requests where id = $1::bigint`,
        [reasonless.id],
      );
      assert(
        reasonlessRow.rows[0]?.status === "pending_manager",
        "a rejection without a reason moved the request",
      );

      const cancelledRequest = await applyFileLeave(officerWithoutBalanceFlag, {
        employeeId,
        leaveType: "emergency",
        startsOn: "2026-12-04",
        endsOn: "2026-12-05",
      });
      assert(cancelledRequest.status === "pending_manager", "filing required the balance flag");
      await query(`update leave_requests set manager_id = null where id = $1::bigint`, [
        cancelledRequest.id,
      ]);
      await applyMoveLeave(hr, {
        requestId: cancelledRequest.id,
        move: "send_to_hr",
        note: "pass",
      });
      const cancelled = await applyMoveLeave(hr, {
        requestId: cancelledRequest.id,
        move: "cancel",
        note: "stop",
      });
      assert(cancelled.status === "cancelled", "cancel stored another status");
      assert(cancelled.managerNote === "pass", "cancel cleared the manager note");
      assert(cancelled.hrNote === "stop", "cancel skipped the HR note");

      await query(`update employees set work_email = $2 where id = $1::bigint`, [
        managerEmployeeId,
        "leave-check-manager@example.com",
      ]);
      const managed = await applyFileLeave(hr, {
        employeeId,
        leaveType: "other",
        startsOn: "2026-12-06",
        endsOn: "2026-12-06",
      });
      await query(`update leave_requests set manager_id = $2::bigint where id = $1::bigint`, [
        managed.id,
        managerEmployeeId,
      ]);
      for (const move of ["send_to_hr", "approve", "reject", "cancel"] as const) {
        let blocked = false;
        try {
          await applyMoveLeave(hr, { requestId: managed.id, move });
        } catch (error) {
          blocked = error instanceof LeaveRequestForbiddenError;
        }
        assert(blocked, "a named account took the manager step");
      }
      const managerActor: Actor = {
        id: "leave-check-manager@example.com",
        email: "leave-check-manager@example.com",
        role: "EMPLOYEE",
        changeDirectory: false,
        correctAttendance: false,
        editLeaveBalances: false,
      };
      const passed = await applyMoveLeave(managerActor, {
        requestId: managed.id,
        move: "send_to_hr",
        note: "from manager",
      });
      assert(passed.status === "pending_hr", "the manager step did not reach HR");
      assert(passed.managerNote === "from manager", "the manager note was dropped");
      let managerApproved = false;
      try {
        await applyMoveLeave(managerActor, { requestId: managed.id, move: "approve" });
      } catch (error) {
        managerApproved = error instanceof LeaveRequestForbiddenError;
      }
      assert(managerApproved, "the manager employee approved leave");
      const finished = await applyMoveLeave(hr, {
        requestId: managed.id,
        move: "approve",
        note: "hr after manager",
      });
      assert(finished.status === "approved", "HR did not approve after the manager");
      assert(finished.managerNote === "from manager", "HR approval rewrote the manager note");
      assert(finished.hrNote === "hr after manager", "HR note was dropped");

      const noisy = await applyFileLeave(hr, {
        employeeId,
        leaveType: "sick",
        startsOn: "2026-12-07",
        endsOn: "2026-12-07",
      });
      await query(`update leave_requests set manager_id = null where id = $1::bigint`, [noisy.id]);
      let ascii = false;
      try {
        await applyMoveLeave(hr, { requestId: noisy.id, move: "send_to_hr", note: "caf\u00e9" });
      } catch (error) {
        ascii = error instanceof LeaveRequestInputError;
      }
      assert(ascii, "a non-ASCII note was stored");
      const noisyRow = await query<{ status: string }>(
        `select status from leave_requests where id = $1::bigint`,
        [noisy.id],
      );
      assert(noisyRow.rows[0]?.status === "pending_manager", "a rejected note moved the request");

      let badDates = false;
      try {
        await applyFileLeave(hr, {
          employeeId,
          leaveType: "sick",
          startsOn: "2026-12-09",
          endsOn: "2026-12-01",
        });
      } catch (error) {
        badDates = error instanceof LeaveRequestInputError;
      }
      assert(badDates, "a reversed date range was stored");
      let badType = false;
      try {
        await applyFileLeave(hr, {
          employeeId,
          leaveType: "vacation",
          startsOn: "2026-12-01",
          endsOn: "2026-12-01",
        });
      } catch (error) {
        badType = error instanceof LeaveRequestInputError;
      }
      assert(badType, "a leave type outside the check was stored");
      throw new Error("rollback leave workflow");
    });
    throw new Error("leave workflow committed");
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "rollback leave workflow") {
      throw error;
    }
  }
  assert((await countOf("leave_requests")) === requestsBefore, "leave check created a request");
  assert((await countOf("leave_balances")) === balancesBefore, "leave check left a balance row");
  assert((await countOf("audit_log")) === auditBefore, "leave check left an audit row");
  console.log("leave checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
