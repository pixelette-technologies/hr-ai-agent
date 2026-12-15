import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { actorFromSession, type Actor, type Role } from "../../shell/actor";
import { endPool, query } from "../../shell/db";
import { DirectoryList } from "./list-view";
import { listWorkingDirectory, type DirectoryPerson } from "./query";
import {
  createEmployee,
  DirectoryDeniedError,
  DirectoryWriteError,
  markLeft,
  softDeleteEmployee,
  updateEmployee,
  type DirectoryInput,
} from "./writes";

const PROBE_EMAILS = [
  "directory-lane-check@example.com",
  "directory-lane-check-2@example.com",
  "directory-lane-check-bad@example.com",
];
const PROBE_SLACKS = ["UTESTDIRECTORY01", "UTESTDIRECTORY02", "UTESTDIRECTORY03"];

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
  }
  const navSource = readFileSync(new URL("../../shell/nav.ts", import.meta.url), "utf8");
  assert(navSource.includes("@/features/directory"), "nav.ts does not mount directory");
  assert(navSource.includes("directoryNav"), "nav.ts omits the directory link");
  assertPresentation();
}

function assertPresentation(): void {
  const indexSource = readFileSync(new URL("index.ts", import.meta.url), "utf8");
  assert(indexSource.includes('label: "People"'), "the visible nav label is not People");

  const pageSource = readFileSync(new URL("directory-page.tsx", import.meta.url), "utf8");
  const titles = pageSource.match(/<h2>[\s\S]*?<\/h2>/g) ?? [];
  assert(titles.length >= 1 && titles.every((title) => title === "<h2>People</h2>"), "the screen title is not People");
  assert(!pageSource.includes("<h1"), "the directory page renders a site header");
  assert(!pageSource.includes("<header"), "the directory page renders a site header");
  assert(pageSource.includes("createEmployeeAction"), "create was removed");
  assert(pageSource.includes("markLeftAction"), "mark left was removed");
  assert(pageSource.includes("softDeleteEmployeeAction"), "soft-delete was removed");
  assert(pageSource.includes("Add employee"), "Add employee is not visible");
  assert(pageSource.includes("Mark left"), "Mark left is not visible");
  assert(pageSource.includes("Soft-delete"), "Soft-delete is not visible");
  assert(pageSource.includes("people-split"), "People is not a split list and detail");
  assert(!pageSource.includes("U0BE15JE5L5"), "the connector Slack id is in the directory page");

  const listSource = readFileSync(new URL("list-view.tsx", import.meta.url), "utf8");
  for (const attribute of ["data-slack", "data-start-date", "data-manager", "data-role", "data-status"]) {
    assert(listSource.includes(attribute), `DirectoryList dropped ${attribute}`);
  }
  for (const word of ["Work email", "Slack user id", "Start date", "Status"]) {
    assert(listSource.includes(word), `DirectoryList dropped ${word}`);
  }
  assert(listSource.includes("var(--fill)"), "the status chip does not use the brand fill");
  assert(!/#[0-9a-fA-F]{3,8}/.test(listSource), "DirectoryList uses a raw color");
  assert(!/\b(?:green|red|blue)\b/i.test(listSource), "the status chip uses a status color");
  assert(!listSource.includes("U0BE15JE5L5"), "the connector Slack id is in DirectoryList");
  assert(listSource.includes("href={`/directory/${person.id}`}"), "People does not open a person");
}

function probeInput(overrides: Partial<DirectoryInput> = {}): DirectoryInput {
  return {
    fullName: "Directory Probe",
    workEmail: PROBE_EMAILS[0],
    slackUserId: PROBE_SLACKS[0],
    role: "EMPLOYEE",
    managerId: null,
    startDate: null,
    status: "active",
    ...overrides,
  };
}

function deniedActor(email: string, role: Role, changeDirectory: boolean): Actor {
  return {
    id: email,
    email,
    role,
    changeDirectory,
    correctAttendance: false,
    editLeaveBalances: false,
  };
}

async function expectFailure(
  work: Promise<unknown>,
  type: typeof DirectoryDeniedError | typeof DirectoryWriteError,
  message: string,
): Promise<void> {
  try {
    await work;
  } catch (error) {
    assert(error instanceof type, `expected ${type.name}`);
    assert(error instanceof Error && error.message === message, `expected "${message}"`);
    return;
  }
  throw new Error(`expected failure: ${message}`);
}

type History = {
  attendance: number;
  breaks: number;
  leaveRequests: number;
  leaveBalances: number;
  corrections: number;
};

async function historyOf(id: string): Promise<History> {
  const result = await query<{
    attendance: number;
    breaks: number;
    leave_requests: number;
    leave_balances: number;
    corrections: number;
  }>(
    `select
       (select count(*)::int from attendance_records where employee_id = $1::bigint) as attendance,
       (select count(*)::int from attendance_breaks b
         join attendance_records r on r.id = b.attendance_record_id
         where r.employee_id = $1::bigint) as breaks,
       (select count(*)::int from leave_requests where employee_id = $1::bigint) as leave_requests,
       (select count(*)::int from leave_balances where employee_id = $1::bigint) as leave_balances,
       (select count(*)::int from attendance_corrections where employee_id = $1::bigint) as corrections`,
    [id],
  );
  const row = result.rows[0];
  assert(row, "history query returned no row");
  return {
    attendance: Number(row.attendance),
    breaks: Number(row.breaks),
    leaveRequests: Number(row.leave_requests),
    leaveBalances: Number(row.leave_balances),
    corrections: Number(row.corrections),
  };
}

function assertSameHistory(before: History, after: History, label: string): void {
  const keys = Object.keys(before) as (keyof History)[];
  for (const key of keys) {
    assert(before[key] === after[key], `${label} ${key} changed`);
  }
}

type StoredRow = {
  full_name: string;
  status: string;
  manager_id: string | null;
  start_date: string | null;
  on_working_list: boolean;
};

async function storedRow(id: string): Promise<StoredRow> {
  const result = await query<StoredRow>(
    `select
       full_name,
       status,
       manager_id::text as manager_id,
       to_char(start_date, 'YYYY-MM-DD') as start_date,
       (deleted_at is null) as on_working_list
     from employees
     where id = $1::bigint`,
    [id],
  );
  const row = result.rows[0];
  assert(row, "employee row is missing");
  return row;
}

async function employeeCount(): Promise<number> {
  const result = await query<{ n: number }>("select count(*)::int as n from employees");
  return Number(result.rows[0]?.n ?? 0);
}

async function auditCount(id: string): Promise<number> {
  const result = await query<{ n: number }>(
    `select count(*)::int as n
     from audit_log
     where entity_type = 'employees' and entity_id = $1`,
    [id],
  );
  return Number(result.rows[0]?.n ?? 0);
}

async function assertSoftDeletedStayOffList(): Promise<void> {
  const hidden = await query<{ id: string }>(
    "select id::text as id from employees where deleted_at is not null",
  );
  const listed = new Set((await listWorkingDirectory()).map((person) => person.id));
  for (const row of hidden.rows) {
    assert(!listed.has(row.id), "a soft-deleted person is on the working list");
  }
}

function assertUnchanged(before: DirectoryPerson, after: DirectoryPerson | undefined): void {
  assert(after, `${before.fullName} left the working list`);
  const fields = [
    "fullName",
    "workEmail",
    "slackUserId",
    "role",
    "managerId",
    "managerName",
    "startDate",
    "status",
  ] as const;
  for (const field of fields) {
    assert(before[field] === after[field], `${before.fullName} ${field} changed`);
  }
}

function rowHtml(html: string, name: string): string {
  const start = html.indexOf(`data-name="${name}"`);
  assert(start >= 0, `${name} was not visible`);
  const open = html.lastIndexOf("<tr", start);
  const next = html.indexOf("<tr", start + 1);
  return html.slice(open, next === -1 ? undefined : next);
}

function assertEmptyEmployment(html: string, name: string): void {
  const block = rowHtml(html, name);
  assert(block.includes('data-start-date=""'), `${name} start date was not empty`);
  assert(block.includes('data-manager=""'), `${name} manager was not empty`);
  assert(block.includes('data-role="EMPLOYEE"'), `${name} role was not EMPLOYEE`);
  assert(block.includes('data-status="active"'), `${name} status was not active`);
  assert(html.includes("Work email"), `${name} is missing work email`);
  assert(html.includes("Slack user id"), `${name} is missing Slack user id`);
  assert(html.includes("Start date"), `${name} is missing start date`);
  assert(html.includes("Status"), `${name} is missing status`);
  assert(!block.includes("U0BE15JE5L5"), "the connector Slack id is on a directory card");
}

async function cleanupProbes(): Promise<void> {
  const hr = actorFromSession("hr@pixelette.tech");
  const rows = await query<{ id: string }>(
    `select id::text as id
     from employees
     where deleted_at is null
       and (
         lower(work_email) = any($1::text[])
         or slack_user_id = any($2::text[])
       )`,
    [PROBE_EMAILS, PROBE_SLACKS],
  );
  for (const row of rows.rows) {
    await softDeleteEmployee(hr, row.id);
  }
}

async function run(): Promise<void> {
  await assertSoftDeletedStayOffList();
  const people = await listWorkingDirectory();
  const ammar = people.find((person) => person.fullName === "Ammar Hanif");
  const bilal = people.find((person) => person.fullName === "Syed Bilal Rashid");
  assert(ammar, "Ammar Hanif was not listed");
  assert(bilal, "Syed Bilal Rashid was not listed");
  assert(ammar.startDate === null && ammar.managerId === null && ammar.managerName === null, "Ammar start date or manager was not empty");
  assert(bilal.startDate === null && bilal.managerId === null && bilal.managerName === null, "Bilal start date or manager was not empty");
  assert(ammar.role === "EMPLOYEE" && bilal.role === "EMPLOYEE", "a stored employee role changed");
  assert(ammar.status === "active" && bilal.status === "active", "a stored employee status changed");
  assert(ammar.slackUserId === "U02RCD68GPJ", "Ammar's Slack user id changed");
  assert(bilal.slackUserId === "U09CK74P961", "Bilal's Slack user id changed");

  const html = renderToStaticMarkup(createElement("main", null, createElement(DirectoryList, { people })));
  assertEmptyEmployment(html, "Ammar Hanif");
  assertEmptyEmployment(html, "Syed Bilal Rashid");
  assert(html.includes('data-slack="U02RCD68GPJ"'), "Ammar's Slack user id was not shown");
  assert(html.includes('data-slack="U09CK74P961"'), "Bilal's Slack user id was not shown");
  assert(!html.includes("U0BE15JE5L5"), "the connector Slack id was rendered");
  assert(html.includes(`href="/directory/${ammar.id}"`), "Ammar does not open a person record");
  assert(html.includes(`href="/directory/${bilal.id}"`), "Bilal does not open a person record");

  const ammarHistory = await historyOf(ammar.id);
  const bilalHistory = await historyOf(bilal.id);
  const beforeRows = await employeeCount();

  const hr = actorFromSession("hr@pixelette.tech");
  const admin = actorFromSession("admin@pixelette.tech");
  const employeeActor = deniedActor("employee.not.named@example.com", "EMPLOYEE", true);
  const outsider = deniedActor("outsider.not.named@example.com", "MANAGER", true);
  const unnamedEmployee = deniedActor("unnamed.employee@example.com", "EMPLOYEE", false);

  await expectFailure(
    createEmployee(employeeActor, probeInput()),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  await expectFailure(
    createEmployee(outsider, probeInput()),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  await expectFailure(
    createEmployee(unnamedEmployee, probeInput()),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  assert((await employeeCount()) === beforeRows, "a rejected actor inserted an employee");

  const probeId = await createEmployee(hr, probeInput());
  assert((await employeeCount()) === beforeRows + 1, "create did not insert a row");

  const created = await storedRow(probeId);
  assert(created.on_working_list === true, "a new employee was not on the working list");
  assert(created.status === "active", "a new employee was not active");

  await expectFailure(
    updateEmployee(employeeActor, probeId, probeInput({ startDate: "2024-04-15", managerId: ammar.id })),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  await expectFailure(
    markLeft(outsider, probeId),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  await expectFailure(
    softDeleteEmployee(unnamedEmployee, probeId),
    DirectoryDeniedError,
    "This actor cannot change the directory",
  );
  const untouched = await storedRow(probeId);
  assert(untouched.start_date === null, "a rejected actor set a start date");
  assert(untouched.manager_id === null, "a rejected actor set a manager");
  assert(untouched.status === "active", "a rejected actor changed status");
  assert(untouched.on_working_list === true, "a rejected actor soft-deleted the row");

  await updateEmployee(
    admin,
    probeId,
    probeInput({
      role: "MANAGER",
      managerId: ammar.id,
      startDate: "2024-04-15",
    }),
  );
  const edited = (await listWorkingDirectory()).find((person) => person.id === probeId);
  assert(edited, "the edited employee left the working list");
  assert(edited.startDate === "2024-04-15", "start date was not saved");
  assert(edited.managerId === ammar.id, "manager was not saved");
  assert(edited.managerName === "Ammar Hanif", "manager name was not shown");
  assert(edited.role === "MANAGER", "role was not saved");
  assert(edited.status === "active", "edit changed status");
  const editedHtml = renderToStaticMarkup(
    createElement("main", null, createElement(DirectoryList, { people: [edited] })),
  );
  assert(editedHtml.includes('data-start-date="2024-04-15"'), "start date was not visible");
  assert(editedHtml.includes('data-manager="Ammar Hanif"'), "manager was not visible");

  const savedAudit = await query<{ actor: string; action: string; detail: string }>(
    `select actor, action, detail
     from audit_log
     where entity_type = 'employees' and entity_id = $1
     order by id desc
     limit 1`,
    [probeId],
  );
  assert(savedAudit.rows[0]?.actor === admin.id, "update audit actor");
  assert(savedAudit.rows[0]?.action === "write", "update audit action");
  assert(savedAudit.rows[0]?.detail === "updated", "update audit detail");

  await expectFailure(
    createEmployee(hr, probeInput({ slackUserId: PROBE_SLACKS[1], fullName: "Directory Probe Two" })),
    DirectoryWriteError,
    "Work email is already in use",
  );
  await expectFailure(
    createEmployee(
      hr,
      probeInput({
        workEmail: PROBE_EMAILS[1],
        fullName: "Directory Probe Slack",
      }),
    ),
    DirectoryWriteError,
    "Slack user id is already in use",
  );
  await expectFailure(
    createEmployee(
      hr,
      probeInput({
        role: "INTERN",
        workEmail: PROBE_EMAILS[2],
        slackUserId: PROBE_SLACKS[2],
      }),
    ),
    DirectoryWriteError,
    "Role must be ADMIN, HR, CEO, MANAGER, or EMPLOYEE",
  );
  await expectFailure(
    updateEmployee(hr, probeId, probeInput({ status: "fired", role: "MANAGER", managerId: ammar.id, startDate: "2024-04-15" })),
    DirectoryWriteError,
    "Status must be active or left",
  );
  await expectFailure(
    updateEmployee(hr, probeId, probeInput({ startDate: "2024-02-31", role: "MANAGER", managerId: ammar.id })),
    DirectoryWriteError,
    "Start date must be a real date",
  );
  await expectFailure(
    updateEmployee(admin, probeId, probeInput({ managerId: "999999999", role: "MANAGER", startDate: "2024-04-15" })),
    DirectoryWriteError,
    "Manager is not on the working list",
  );
  const stillEdited = await storedRow(probeId);
  assert(stillEdited.start_date === "2024-04-15", "a rejected edit changed the start date");
  assert(stillEdited.manager_id === ammar.id, "a rejected edit changed the manager");
  assert(stillEdited.on_working_list === true, "a rejected edit soft-deleted the row");

  const probeHistory = await historyOf(probeId);
  const auditBeforeLeft = await auditCount(probeId);
  await markLeft(hr, probeId);
  const left = (await listWorkingDirectory()).find((person) => person.id === probeId);
  assert(left, "a left person left the working list");
  assert(left.status === "left", "mark left did not set status");
  assert(left.startDate === "2024-04-15", "mark left cleared the start date");
  assert(left.managerName === "Ammar Hanif", "mark left cleared the manager");
  const leftRow = await storedRow(probeId);
  assert(leftRow.on_working_list === true, "mark left set deleted_at");
  assert(leftRow.status === "left", "stored status was not left");
  assertSameHistory(probeHistory, await historyOf(probeId), "mark left");
  assert((await auditCount(probeId)) === auditBeforeLeft + 1, "mark left did not append an audit row");

  const rowsBeforeSoftDelete = await employeeCount();
  const auditBeforeSoftDelete = await auditCount(probeId);
  await softDeleteEmployee(hr, probeId);
  assert((await employeeCount()) === rowsBeforeSoftDelete, "soft-delete removed the employee row");
  const hidden = await storedRow(probeId);
  assert(hidden.on_working_list === false, "soft-delete left deleted_at null");
  assert(hidden.status === "left", "soft-delete changed status");
  assert(!(await listWorkingDirectory()).some((person) => person.id === probeId), "a soft-deleted person stayed on the working list");
  assertSameHistory(probeHistory, await historyOf(probeId), "soft-delete");
  assert((await auditCount(probeId)) === auditBeforeSoftDelete + 1, "soft-delete did not keep the audit rows");
  const softAudit = await query<{ actor: string; action: string; detail: string }>(
    `select actor, action, detail
     from audit_log
     where entity_type = 'employees' and entity_id = $1
     order by id desc
     limit 1`,
    [probeId],
  );
  assert(softAudit.rows[0]?.detail === "soft-deleted", "soft-delete audit detail");
  assert(softAudit.rows[0]?.action === "write", "soft-delete audit action");
  assert(softAudit.rows[0]?.actor === hr.id, "soft-delete audit actor");

  const reusedId = await createEmployee(hr, probeInput());
  assert(reusedId !== probeId, "reuse updated the soft-deleted row");
  const reused = await storedRow(reusedId);
  assert(reused.on_working_list === true, "a reused email was not listed");
  assert(reused.status === "active", "reused row was not active");
  await updateEmployee(hr, reusedId, probeInput({ status: "left" }));
  const reusedLeft = (await listWorkingDirectory()).find((person) => person.id === reusedId);
  assert(reusedLeft?.status === "left", "editing status to left dropped the person");
  assert((await storedRow(reusedId)).on_working_list === true, "editing status to left set deleted_at");
  await updateEmployee(hr, reusedId, probeInput({ status: "active" }));
  await softDeleteEmployee(admin, reusedId);
  const reusedHidden = await storedRow(reusedId);
  assert(reusedHidden.on_working_list === false, "the reused row stayed listed");
  assert(reusedHidden.status === "active", "soft-delete changed an active status");
  assert(!(await listWorkingDirectory()).some((person) => person.id === reusedId), "the reused row stayed on the working list");
  assert((await employeeCount()) === beforeRows + 2, "soft-delete deleted a row");

  const after = await listWorkingDirectory();
  assertUnchanged(ammar, after.find((person) => person.id === ammar.id));
  assertUnchanged(bilal, after.find((person) => person.id === bilal.id));
  assertSameHistory(ammarHistory, await historyOf(ammar.id), "Ammar Hanif");
  assertSameHistory(bilalHistory, await historyOf(bilal.id), "Syed Bilal Rashid");
  await assertSoftDeletedStayOffList();
}

let ready = false;

async function main(): Promise<void> {
  scanSources();
  loadEnvFile();
  ready = true;
  await cleanupProbes();
  await run();
  console.log("directory checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (ready) {
      try {
        await cleanupProbes();
      } catch (error: unknown) {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
      }
    }
    await endPool();
  });
