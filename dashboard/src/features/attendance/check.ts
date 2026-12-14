import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { actorFromSession, type Actor, type Role } from "@/shell/actor";
import { endPool, query, withTransaction, type Sql } from "@/shell/db";
import { attendanceNav } from "./index";
import { readAttendanceRegister, readEmployeeAttendance } from "./query";
import { ATTENDANCE_STATUSES, AttendanceError } from "./rules";
import { AttendanceRegisterView } from "./view";
import {
  addAttendanceBreak,
  applyAttendanceBreak,
  applyAttendanceCorrection,
  correctAttendance,
  type BreakInput,
  type CorrectionInput,
} from "./write";

const PROBE_DATE = "2099-06-15";
const CHECK_IN = "2099-06-15T12:00:00+05:00";
const CHECK_OUT = "2099-06-15T21:00:00+05:00";
const BREAK_START = "2099-06-15T13:00:00+05:00";
const BREAK_END = "2099-06-15T13:20:00+05:00";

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

function scanSources(): void {
  const folder = new URL(".", import.meta.url);
  for (const name of readdirSync(folder)) {
    if (name === "check.ts" || !/\.(ts|tsx)$/.test(name)) {
      continue;
    }
    const source = readFileSync(new URL(name, folder), "utf8");
    assert(!/\bdelete\s+from\b/i.test(source), `${name} deletes rows`);
    assert(!/\bupdate\s+attendance_corrections\b/i.test(source), `${name} updates a correction`);
    assert(!/\bupdate\s+audit_log\b/i.test(source), `${name} updates the audit log`);
  }
  const navSource = readFileSync(new URL("../../shell/nav.ts", import.meta.url), "utf8");
  assert(navSource.includes("@/features/attendance"), "nav.ts does not mount attendance");
  assert(navSource.includes("attendanceNav"), "nav.ts omits the attendance link");
  const writeSource = readFileSync(new URL("./write.ts", import.meta.url), "utf8");
  assert(writeSource.includes("withTransaction"), "attendance writes are not in a transaction");
  assert(writeSource.includes("insertAudit"), "attendance writes skip the audit log");
  const actionSource = readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
  assert(actionSource.includes("requireActor"), "attendance actions skip the session");
  assert(attendanceNav.href === "/attendance" && attendanceNav.label === "Attendance", "nav item changed");
  const screenSource = readFileSync(new URL("./screen.tsx", import.meta.url), "utf8");
  assert(
    screenSource.includes('from "@/features/audit/export-form"'),
    "attendance screen does not import the audit export",
  );
  assert(screenSource.includes("<ExportForm"), "attendance screen does not render the audit export");
  assert(
    !screenSource.includes("exportAttendanceRegister"),
    "attendance screen added a second export query",
  );
  const viewSource = readFileSync(new URL("./view.tsx", import.meta.url), "utf8");
  assert(!viewSource.includes("Save correction"), "register still renders the correction form");
  assert(!viewSource.includes('name="status"'), "register still writes a status");
}

function actor(email: string, role: Role, correctAttendance: boolean): Actor {
  return {
    id: email,
    email,
    role,
    changeDirectory: false,
    correctAttendance,
    editLeaveBalances: false,
  };
}

function correction(recordId: string, overrides: Partial<CorrectionInput> = {}): CorrectionInput {
  return {
    recordId,
    checkIn: null,
    checkOut: null,
    netHours: null,
    source: "SLACK",
    note: null,
    status: "Present",
    reason: "resolve review",
    ...overrides,
  };
}

async function expectFailure(work: Promise<unknown>, message: string): Promise<void> {
  try {
    await work;
  } catch (error) {
    assert(error instanceof AttendanceError, "expected AttendanceError");
    assert(error.message === message, `expected "${message}" but got "${error.message}"`);
    return;
  }
  throw new Error(`expected failure: ${message}`);
}

type Totals = {
  records: number;
  breaks: number;
  corrections: number;
  audits: number;
};

async function totals(): Promise<Totals> {
  const result = await query<{
    records: number;
    breaks: number;
    corrections: number;
    audits: number;
  }>(
    `select
       (select count(*)::int from attendance_records) as records,
       (select count(*)::int from attendance_breaks) as breaks,
       (select count(*)::int from attendance_corrections) as corrections,
       (select count(*)::int from audit_log) as audits`,
  );
  const row = result.rows[0];
  assert(row, "totals query returned no row");
  return {
    records: Number(row.records),
    breaks: Number(row.breaks),
    corrections: Number(row.corrections),
    audits: Number(row.audits),
  };
}

function sameTotals(before: Totals, after: Totals): boolean {
  return (
    before.records === after.records &&
    before.breaks === after.breaks &&
    before.corrections === after.corrections &&
    before.audits === after.audits
  );
}

function iso(value: Date | string | null): string | null {
  if (value === null) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function assertRegisterMatchesDatabase(workDate: string): Promise<void> {
  const register = await readAttendanceRegister(workDate);
  const stored = await query<{
    id: string;
    full_name: string;
    check_in: Date | null;
    check_out: Date | null;
    net_hours: string | null;
    source: string;
    note: string | null;
    status: string;
  }>(
    `select
       r.id::text as id,
       e.full_name,
       r.check_in,
       r.check_out,
       r.net_hours::text as net_hours,
       r.source,
       r.note,
       r.status
     from attendance_records r
     join employees e on e.id = r.employee_id
     where r.work_date = $1::date
     order by lower(e.full_name), r.id`,
    [workDate],
  );
  assert(register.workDate === workDate, "register date changed");
  assert(register.rows.length === stored.rows.length, `${workDate} row count differs from Neon`);
  for (let index = 0; index < stored.rows.length; index += 1) {
    const expected = stored.rows[index];
    const actual = register.rows[index];
    assert(expected && actual, "missing attendance row");
    assert(actual.id === expected.id, "attendance id differs");
    assert(actual.employeeName === expected.full_name, "employee name differs");
    assert(actual.checkIn === iso(expected.check_in), "check-in differs from Neon");
    assert(actual.checkOut === iso(expected.check_out), "check-out differs from Neon");
    assert(actual.netHours === expected.net_hours, "net hours differ from Neon");
    assert(actual.source === expected.source, "source differs from Neon");
    assert(actual.note === expected.note, "note differs from Neon");
    assert(actual.status === expected.status, "status differs from Neon");
    const breaks = await query<{
      id: string;
      started_at: Date;
      ended_at: Date | null;
      note: string | null;
    }>(
      `select id::text as id, started_at, ended_at, note
       from attendance_breaks
       where attendance_record_id = $1::bigint
       order by started_at, id`,
      [actual.id],
    );
    assert(actual.breaks.length === breaks.rows.length, "break count differs from Neon");
    for (let breakIndex = 0; breakIndex < breaks.rows.length; breakIndex += 1) {
      const expectedBreak = breaks.rows[breakIndex];
      const actualBreak = actual.breaks[breakIndex];
      assert(expectedBreak && actualBreak, "missing break");
      assert(actualBreak.startedAt === iso(expectedBreak.started_at), "break start differs");
      assert(actualBreak.endedAt === iso(expectedBreak.ended_at), "break end differs");
      assert(actualBreak.note === expectedBreak.note, "break note differs");
    }
  }

  const summary = await query<Record<string, number>>(
    `select
       recorded,
       present,
       late,
       early_departure,
       approved_leave,
       sick_leave_verified,
       sick_leave_pending,
       casual_leave,
       absent_lwop,
       unauthorized_absence,
       pending_hr_review
     from attendance_day_summary
     where work_date = $1::date`,
    [workDate],
  );
  const columns: Record<(typeof ATTENDANCE_STATUSES)[number], string> = {
    Present: "present",
    Late: "late",
    "Early Departure": "early_departure",
    "Approved Leave": "approved_leave",
    "Sick Leave (Verified)": "sick_leave_verified",
    "Sick Leave (Pending Medical Certificate)": "sick_leave_pending",
    "Casual Leave": "casual_leave",
    "Absent / LWOP": "absent_lwop",
    "Unauthorized Absence": "unauthorized_absence",
    "Pending HR Review": "pending_hr_review",
  };
  if (summary.rows.length === 0) {
    assert(register.rows.length === 0, "summary was empty while attendance rows exist");
    assert(register.summary.recorded === 0, "recorded was not zero");
    for (const status of ATTENDANCE_STATUSES) {
      assert(register.summary.counts[status] === 0, `${status} was not zero`);
    }
    return;
  }
  const row = summary.rows[0];
  assert(row, "summary row missing");
  assert(register.summary.recorded === Number(row.recorded), "recorded differs from the summary");
  for (const status of ATTENDANCE_STATUSES) {
    assert(
      register.summary.counts[status] === Number(row[columns[status]]),
      `${status} differs from the summary`,
    );
  }
}

function renderRegister(
  register: Awaited<ReturnType<typeof readAttendanceRegister>>,
  canCorrect: boolean,
): string {
  return renderToStaticMarkup(
    createElement(AttendanceRegisterView, {
      register,
      canCorrect,
      breakAction: () => undefined,
    }),
  );
}

async function rolledBack(fn: (tx: Sql) => Promise<void>): Promise<void> {
  let failure: unknown;
  try {
    await withTransaction(async (tx) => {
      try {
        await fn(tx);
      } catch (error) {
        failure = error;
      }
      throw new Error("rollback-check");
    });
  } catch (error) {
    if (error instanceof Error && error.message === "rollback-check") {
      if (failure) {
        throw failure;
      }
      return;
    }
    throw error;
  }
  throw new Error("attendance check committed a transaction");
}

function shiftDate(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 2099, (month ?? 1) - 1, (day ?? 1) + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function assertEmployeeHistory(employeeId: string): Promise<void> {
  assert((await readEmployeeAttendance("nope")).length === 0, "invalid employee id invented a date");
  assert(
    (await readEmployeeAttendance("999999999")).length === 0,
    "missing employee invented a date",
  );

  const latest = await query<{ work_date: string | null }>(
    `select to_char(max(work_date), 'YYYY-MM-DD') as work_date
     from attendance_records
     where employee_id = $1::bigint`,
    [employeeId],
  );
  const origin = latest.rows[0]?.work_date ?? "2099-01-01";

  await rolledBack(async (tx) => {
    const storedDates: string[] = [];
    let newestId = "";
    for (let offset = 1; offset <= 16; offset += 1) {
      if (offset === 8) {
        continue;
      }
      const workDate = shiftDate(origin, offset);
      storedDates.push(workDate);
      const inserted = await tx.query<{ id: string }>(
        `insert into attendance_records (
           employee_id, work_date, check_in, source, note, status
         ) values (
           $1::bigint, $2::date, $3::timestamptz, 'SLACK', 'history', 'Present'
         )
         returning id::text`,
        [employeeId, workDate, new Date(`${workDate}T08:00:00+05:00`)],
      );
      const id = inserted.rows[0]?.id;
      assert(id, "history row was not inserted");
      if (offset === 16) {
        newestId = id;
        await tx.query(
          `insert into attendance_breaks (
             attendance_record_id, started_at, ended_at, note
           ) values (
             $1::bigint, $2::timestamptz, $3::timestamptz, 'history break'
           )`,
          [
            id,
            new Date(`${workDate}T09:00:00+05:00`),
            new Date(`${workDate}T09:15:00+05:00`),
          ],
        );
      }
    }
    assert(storedDates.length === 15, "history fixture stored the wrong number of dates");
    const history = await readEmployeeAttendance(employeeId);
    const expected = [...storedDates].sort().reverse().slice(0, 14);
    assert(history.length === 14, "history did not return the newest 14 stored rows");
    assert(history.length <= 14, "history returned more than 14 rows");
    assert(
      history.map((row) => row.workDate).join(",") === expected.join(","),
      "history was not newest-first stored dates",
    );
    assert(!history.some((row) => row.workDate === shiftDate(origin, 8)), "history invented a date");
    assert(
      !history.some((row) => row.workDate === shiftDate(origin, 1)),
      "history kept a date outside the newest 14",
    );
    for (const row of history) {
      assert(storedDates.includes(row.workDate), "history returned a date that is not stored");
      assert(row.employeeId === employeeId, "history row changed employee");
      assert(row.source === "SLACK", "history source changed");
      assert(row.note === "history", "history note changed");
      assert(row.status === "Present", "history status changed");
      assert(row.netHours === null, "history invented net hours");
      assert(row.checkOut === null, "history invented a check-out");
      assert(
        row.checkIn === new Date(`${row.workDate}T08:00:00+05:00`).toISOString(),
        "history check-in differs from the stored row",
      );
    }
    const newest = history[0];
    assert(newest && newest.id === newestId, "newest history row was not first");
    assert(newest.breaks.length === 1, "history dropped a stored break");
    assert(newest.breaks[0]?.note === "history break", "history break note changed");
    assert(
      history.slice(1).every((row) => row.breaks.length === 0),
      "history invented a break",
    );
  });

  const stored = await query<{ work_date: string }>(
    `select to_char(work_date, 'YYYY-MM-DD') as work_date
     from attendance_records
     where employee_id = $1::bigint
     order by work_date desc, id desc
     limit 14`,
    [employeeId],
  );
  const live = await readEmployeeAttendance(employeeId);
  assert(live.length <= 14, "stored history exceeded 14 rows");
  assert(live.length === stored.rows.length, "stored history invented or dropped a date");
  for (let index = 0; index < stored.rows.length; index += 1) {
    assert(
      live[index]?.workDate === stored.rows[index]?.work_date,
      "stored history date differs from Neon",
    );
  }
}

async function run(): Promise<void> {
  const people = await query<{ id: string; full_name: string; status: string; listed: boolean }>(
    `select id::text as id, full_name, status, (deleted_at is null) as listed
     from employees
     where full_name in ('Ammar Hanif', 'Syed Bilal Rashid')
     order by full_name`,
  );
  assert(people.rows.length === 2, "the two employees were not both found");
  assert(
    people.rows.every((person) => person.status === "active" && person.listed),
    "an employee is not active",
  );
  const ammar = people.rows.find((person) => person.full_name === "Ammar Hanif");
  assert(ammar, "Ammar Hanif was not found");

  const headcount = await query<{ n: number }>(
    `select count(*)::int as n
     from employees
     where status = 'active' and deleted_at is null`,
  );
  const activeCount = Number(headcount.rows[0]?.n ?? 0);
  const namedActive = await query<{ n: number }>(
    `select count(*)::int as n
     from employees
     where status = 'active'
       and deleted_at is null
       and full_name in ('Ammar Hanif', 'Syed Bilal Rashid')`,
  );
  assert(Number(namedActive.rows[0]?.n ?? 0) === 2, "headcount does not include both employees");

  const empty = await readAttendanceRegister(PROBE_DATE);
  assert(empty.rows.length === 0, "probe date already has attendance rows");
  assert(empty.activeHeadcount === activeCount, "headcount differs from Neon");
  assert(empty.activeHeadcount >= 2, "headcount is below the two active employees");
  await assertRegisterMatchesDatabase(PROBE_DATE);
  const emptyHtml = renderRegister(empty, false);
  for (const status of ATTENDANCE_STATUSES) {
    assert(emptyHtml.includes(`${status}: 0`), `empty day did not show zero for ${status}`);
  }
  assert(emptyHtml.includes("No attendance rows for this date."), "empty day invented a row");
  assert(emptyHtml.includes(`Active headcount: ${empty.activeHeadcount}`), "headcount was not shown");
  assert(!emptyHtml.includes("Ammar Hanif"), "empty day invented Ammar");
  assert(!emptyHtml.includes("Save correction"), "empty read-only day showed a correction form");

  const dates = await query<{ work_date: string }>(
    `select to_char(work_date, 'YYYY-MM-DD') as work_date
     from attendance_records
     group by work_date
     order by work_date
     limit 5`,
  );
  for (const row of dates.rows) {
    await assertRegisterMatchesDatabase(row.work_date);
  }

  const before = await totals();
  const hr = actorFromSession("hr@pixelette.tech");
  const admin = actorFromSession("admin@pixelette.tech");
  const employee = actor("employee.not.named@example.com", "EMPLOYEE", true);
  const outsider = actor("outsider.not.named@example.com", "MANAGER", false);

  await expectFailure(
    correctAttendance(employee, correction("1", { status: "Late", reason: "mine" })),
    "Attendance corrections are not allowed for this actor",
  );
  await expectFailure(
    addAttendanceBreak(employee, {
      recordId: "1",
      startedAt: BREAK_START,
      endedAt: null,
      note: null,
    }),
    "Attendance corrections are not allowed for this actor",
  );
  await expectFailure(
    correctAttendance(outsider, correction("1", { reason: "not named" })),
    "Attendance corrections are not allowed for this actor",
  );
  await expectFailure(
    correctAttendance(
      hr,
      correction("1", { checkIn: "2099-06-15T18:00", checkOut: "2099-06-15T09:00" }),
    ),
    "Check-out cannot be earlier than check-in",
  );
  await expectFailure(
    correctAttendance(hr, correction("1", { reason: "résumé" })),
    "Reason must be ASCII",
  );
  await expectFailure(
    addAttendanceBreak(hr, {
      recordId: "1",
      startedAt: "2099-06-15T18:00",
      endedAt: "2099-06-15T09:00",
      note: "café",
    }),
    "Break end cannot be earlier than the start",
  );
  await expectFailure(
    correctAttendance(hr, correction("999999999")),
    "Attendance record was not found",
  );
  assert(sameTotals(before, await totals()), "a rejected attendance write changed Neon");

  await rolledBack(async (tx) => {
    const seeded = await tx.query<{ id: string }>(
      `insert into attendance_records (
         employee_id, work_date, check_in, source, status
       ) values (
         $1::bigint, $2::date, $3::timestamptz, 'SLACK', 'Pending HR Review'
       )
       returning id::text`,
      [ammar.id, PROBE_DATE, new Date(CHECK_IN)],
    );
    const recordId = seeded.rows[0]?.id;
    assert(recordId, "probe attendance row was not inserted");

    const seededRegister = await readAttendanceRegister(PROBE_DATE);
    assert(seededRegister.rows.length === 1, "probe register did not show the row");
    assert(seededRegister.rows[0]?.employeeName === "Ammar Hanif", "probe row invented another person");
    assert(seededRegister.rows[0]?.status === "Pending HR Review", "probe status changed");
    assert(seededRegister.rows[0]?.source === "SLACK", "probe source changed");
    assert(
      seededRegister.rows[0]?.checkIn === new Date(CHECK_IN).toISOString(),
      `probe check-in ${seededRegister.rows[0]?.checkIn} !== ${new Date(CHECK_IN).toISOString()}`,
    );
    assert(seededRegister.rows[0]?.checkOut === null, "probe check-out was set");
    assert(seededRegister.rows[0]?.netHours === null, "probe net hours was set");
    assert(seededRegister.rows[0]?.note === null, "probe note was set");
    assert(seededRegister.rows[0]?.breaks.length === 0, "probe row invented a break");
    assert(seededRegister.summary.counts["Pending HR Review"] === 1, "pending count was not 1");
    assert(seededRegister.summary.recorded === 1, "recorded was not 1");
    assert(seededRegister.activeHeadcount === activeCount, "headcount changed while seeding");
    const seededHtml = renderRegister(seededRegister, true);
    assert(seededHtml.includes("Ammar Hanif"), "row did not show the employee");
    assert(seededHtml.includes("Check-in 2099-06-15 12:00"), "row did not show check-in");
    assert(seededHtml.includes("Check-out none"), "row did not show an empty check-out");
    assert(seededHtml.includes("Net hours none"), "row did not show empty net hours");
    assert(seededHtml.includes("Source SLACK"), "row did not show source");
    assert(seededHtml.includes("Note none"), "row did not show an empty note");
    assert(seededHtml.includes("Status Pending HR Review"), "row did not show status");
    assert(seededHtml.includes("Pending HR review."), "pending row was not marked");
    assert(seededHtml.includes("No breaks"), "row did not show an empty break list");
    assert(
      seededHtml.includes(`href="/directory/${ammar.id}"`),
      "row did not open the person record",
    );
    assert(!seededHtml.includes("Save correction"), "register showed a correction form");
    assert(!seededHtml.includes('name="status"'), "register wrote a status");
    assert(seededHtml.includes("Add break"), "named actor did not see the break form");
    await assertRegisterMatchesDatabase(PROBE_DATE);

    await expectFailure(
      applyAttendanceCorrection(tx, employee, correction(recordId, { status: "Late", reason: "mine" })),
      "Attendance corrections are not allowed for this actor",
    );
    await expectFailure(
      applyAttendanceCorrection(tx, outsider, correction(recordId, { reason: "not named" })),
      "Attendance corrections are not allowed for this actor",
    );

    await applyAttendanceCorrection(tx, hr, correction(recordId));
    await applyAttendanceCorrection(
      tx,
      admin,
      correction(recordId, { checkOut: "2099-06-15T21:00", reason: "set checkout" }),
    );

    const corrections = await tx.query<{
      field_name: string;
      previous_value: string | null;
      new_value: string | null;
      reason: string;
      corrected_by: string;
    }>(
      `select field_name, previous_value, new_value, reason, corrected_by
       from attendance_corrections
       where attendance_record_id = $1::bigint
       order by id`,
      [recordId],
    );
    assert(corrections.rows.length === 2, "a second correction replaced the first");
    assert(corrections.rows[0]?.field_name === "status", "first correction field changed");
    assert(corrections.rows[0]?.previous_value === "Pending HR Review", "first previous value changed");
    assert(corrections.rows[0]?.new_value === "Present", "first new value changed");
    assert(corrections.rows[0]?.reason === "resolve review", "first reason changed");
    assert(corrections.rows[0]?.corrected_by === hr.id, "first actor changed");
    assert(corrections.rows[1]?.field_name === "check_out", "second correction field changed");
    assert(corrections.rows[1]?.previous_value === null, "second previous value changed");
    assert(
      corrections.rows[1]?.new_value === new Date(CHECK_OUT).toISOString(),
      "second new value changed",
    );
    assert(corrections.rows[1]?.corrected_by === admin.id, "second actor changed");

    const current = await tx.query<{ status: string; check_out: Date | null; check_in: Date | null }>(
      `select status, check_in, check_out
       from attendance_records
       where id = $1::bigint`,
      [recordId],
    );
    assert(current.rows[0]?.status === "Present", "attendance status was not updated");
    assert(iso(current.rows[0]?.check_in ?? null) === new Date(CHECK_IN).toISOString(), "check-in was rewritten");
    assert(
      iso(current.rows[0]?.check_out ?? null) === new Date(CHECK_OUT).toISOString(),
      "check-out was not updated",
    );

    const audits = await tx.query<{ action: string; detail: string | null }>(
      `select action, detail
       from audit_log
       where entity_type = 'attendance_records' and entity_id = $1
       order by id`,
      [recordId],
    );
    assert(audits.rows.length === 2, "each correction did not append an audit row");
    assert(audits.rows.every((row) => row.action === "write"), "audit action was not write");

    const correctionsBeforeReject = corrections.rows.length;
    const auditsBeforeReject = audits.rows.length;
    await expectFailure(
      applyAttendanceCorrection(
        tx,
        hr,
        correction(recordId, { status: "Present", checkOut: "2099-06-15T08:00", reason: "too early" }),
      ),
      "Check-out cannot be earlier than check-in",
    );
    const correctionsAfterReject = await tx.query<{ n: number }>(
      `select count(*)::int as n from attendance_corrections where attendance_record_id = $1::bigint`,
      [recordId],
    );
    const auditsAfterReject = await tx.query<{ n: number }>(
      `select count(*)::int as n
       from audit_log
       where entity_type = 'attendance_records' and entity_id = $1`,
      [recordId],
    );
    assert(
      Number(correctionsAfterReject.rows[0]?.n ?? 0) === correctionsBeforeReject,
      "an early check-out wrote a correction",
    );
    assert(
      Number(auditsAfterReject.rows[0]?.n ?? 0) === auditsBeforeReject,
      "an early check-out wrote an audit row",
    );
    const still = await tx.query<{ check_out: Date | null }>(
      `select check_out from attendance_records where id = $1::bigint`,
      [recordId],
    );
    assert(
      iso(still.rows[0]?.check_out ?? null) === new Date(CHECK_OUT).toISOString(),
      "an early check-out changed the attendance row",
    );

    const breakInput: BreakInput = {
      recordId,
      startedAt: "2099-06-15T13:00",
      endedAt: "2099-06-15T13:20",
      note: "tea",
    };
    const inserted = await applyAttendanceBreak(tx, admin, breakInput);
    assert(inserted.inserted, "the first break was not stored");
    const duplicate = await applyAttendanceBreak(tx, admin, {
      ...breakInput,
      endedAt: "2099-06-15T13:40",
      note: "tea again",
    });
    assert(!duplicate.inserted, "the same break was stored twice");
    const storedBreaks = await tx.query<{ note: string | null; started_at: Date; ended_at: Date | null }>(
      `select note, started_at, ended_at
       from attendance_breaks
       where attendance_record_id = $1::bigint
       order by id`,
      [recordId],
    );
    assert(storedBreaks.rows.length === 1, "submitting the same break twice left more than one row");
    assert(storedBreaks.rows[0]?.note === "tea", "the duplicate break replaced the first");
    assert(iso(storedBreaks.rows[0]?.started_at ?? null) === new Date(BREAK_START).toISOString(), "break start changed");
    assert(iso(storedBreaks.rows[0]?.ended_at ?? null) === new Date(BREAK_END).toISOString(), "break end changed");

    const finalRegister = await readAttendanceRegister(PROBE_DATE);
    const finalHtml = renderRegister(finalRegister, false);
    assert(finalHtml.includes("Status Present"), "corrected status was not shown");
    assert(finalHtml.includes("Check-out 2099-06-15 21:00"), "corrected check-out was not shown");
    assert(finalHtml.includes("2099-06-15 13:00 to 2099-06-15 13:20 (tea)"), "break was not shown");
    assert(finalHtml.includes("This account cannot correct attendance."), "read-only register showed no denial");
    assert(!finalHtml.includes("Save correction"), "read-only register showed a correction form");
    assert(!finalHtml.includes("tea again"), "the duplicate break was shown");
    await assertRegisterMatchesDatabase(PROBE_DATE);
  });

  assert(sameTotals(before, await totals()), "the rolled-back attendance check changed Neon");
  await assertEmployeeHistory(ammar.id);
  assert(sameTotals(before, await totals()), "the history read changed Neon");
  const after = await readAttendanceRegister(PROBE_DATE);
  assert(after.rows.length === 0, "probe attendance row was committed");
  assert(after.summary.counts.Present === 0, "probe summary was committed");
}

async function main(): Promise<void> {
  scanSources();
  loadEnvFile();
  await run();
  console.log("attendance checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
