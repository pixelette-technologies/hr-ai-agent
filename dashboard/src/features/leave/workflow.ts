import type { Actor } from "../../shell/actor";
import { insertAudit } from "../../shell/audit";
import { query, withTransaction } from "../../shell/db";
import { LEAVE_TYPES, type LeaveStatus, type LeaveType } from "./requests";

const LEAVE_OFFICERS = ["hr@pixelette.tech", "admin@pixelette.tech"] as const;
const MOVES = ["send_to_hr", "approve", "reject", "cancel"] as const;
const EMPLOYEE_ID = /^[1-9]\d{0,18}$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type LeaveMove = (typeof MOVES)[number];

export type LeaveEmployeeOption = {
  id: string;
  fullName: string;
};

export type FileLeaveInput = {
  employeeId: string;
  leaveType: string;
  startsOn: string;
  endsOn: string;
};

export type MoveLeaveInput = {
  requestId: string;
  move: string;
  note?: string;
};

export type FiledLeaveRequest = {
  id: string;
  employeeId: string;
  managerId: string | null;
  status: "pending_manager";
  leaveType: LeaveType;
  startsOn: string;
  endsOn: string;
};

export type MovedLeaveRequest = {
  id: string;
  status: LeaveStatus;
  managerNote: string | null;
  hrNote: string | null;
};

export type LeaveFormState = { ok: true } | { ok: false; message: string };

export class LeaveRequestForbiddenError extends Error {
  constructor(message = "This actor cannot do that with leave") {
    super(message);
    this.name = "LeaveRequestForbiddenError";
  }
}

export class LeaveRequestInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaveRequestInputError";
  }
}

export class LeaveRequestNotFoundError extends Error {
  constructor(message = "Leave request was not found") {
    super(message);
    this.name = "LeaveRequestNotFoundError";
  }
}

type RequestLock = {
  id: string;
  status: string;
  manager_id: string | null;
  employee_id: string;
  leave_type: string;
  starts_on: string;
  ends_on: string;
};

type MovedRow = {
  id: string;
  status: string;
  manager_note: string | null;
  hr_note: string | null;
};

type BalanceColumn = "sick_days" | "casual_days" | "annual_days" | "paternity_days";

const BALANCE_COLUMNS: Partial<Record<LeaveType, BalanceColumn>> = {
  sick: "sick_days",
  casual: "casual_days",
  annual: "annual_days",
  paternity: "paternity_days",
};

/** Inclusive Mon–Fri count between YYYY-MM-DD dates (UTC calendar days). */
export function weekdayCount(startsOn: string, endsOn: string): number {
  const start = parseUtcDate(startsOn);
  const end = parseUtcDate(endsOn);
  let count = 0;
  for (let time = start.getTime(); time <= end.getTime(); time += 86_400_000) {
    const day = new Date(time).getUTCDay();
    if (day !== 0 && day !== 6) {
      count += 1;
    }
  }
  return count;
}

function parseUtcDate(value: string): Date {
  const match = DATE.exec(value);
  if (!match) {
    throw new LeaveRequestInputError("Dates must be YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

export function isLeaveOfficer(actor: Actor): boolean {
  return (
    (LEAVE_OFFICERS as readonly string[]).includes(actor.email) && actor.role !== "EMPLOYEE"
  );
}

export function leaveMovesFor(
  actor: Actor,
  request: { status: LeaveStatus; managerId: string | null },
  actorEmployeeId: string | null,
): LeaveMove[] {
  if (request.status === "pending_manager") {
    const holdsManagerStep =
      request.managerId === null
        ? isLeaveOfficer(actor)
        : actorEmployeeId !== null && actorEmployeeId === request.managerId;
    if (!holdsManagerStep) {
      return [];
    }
    if (isLeaveOfficer(actor) && request.managerId === null) {
      return ["send_to_hr", "reject", "cancel"];
    }
    return ["send_to_hr", "reject"];
  }
  if (request.status === "pending_hr" && isLeaveOfficer(actor)) {
    return ["approve", "reject", "cancel"];
  }
  return [];
}

export const LEAVE_MOVE_LABELS: Record<LeaveMove, string> = {
  send_to_hr: "Send to HR",
  approve: "Approve",
  reject: "Reject",
  cancel: "Cancel",
};

function parseId(value: string, label: string): string {
  const trimmed = value.trim();
  if (!EMPLOYEE_ID.test(trimmed)) {
    throw new LeaveRequestInputError(`${label} is required`);
  }
  return trimmed;
}

function parseDate(value: string): string {
  const trimmed = value.trim();
  const match = DATE.exec(trimmed);
  if (!match) {
    throw new LeaveRequestInputError("Dates must be YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new LeaveRequestInputError("Dates must be YYYY-MM-DD");
  }
  return trimmed;
}

function parseLeaveType(value: string): LeaveType {
  const trimmed = value.trim();
  if ((LEAVE_TYPES as readonly string[]).includes(trimmed)) {
    return trimmed as LeaveType;
  }
  throw new LeaveRequestInputError("Leave type must be sick, casual, emergency, or other");
}

function parseNote(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!/^[\x00-\x7F]*$/.test(trimmed)) {
    throw new LeaveRequestInputError("Notes must be ASCII");
  }
  if (trimmed.length > 2000) {
    throw new LeaveRequestInputError("Note is too long");
  }
  return trimmed;
}

function parseMove(value: string): LeaveMove {
  const trimmed = value.trim();
  if ((MOVES as readonly string[]).includes(trimmed)) {
    return trimmed as LeaveMove;
  }
  throw new LeaveRequestInputError("Choose a leave move");
}

function leaveStatus(value: string): LeaveStatus {
  if (
    value === "pending_manager" ||
    value === "pending_hr" ||
    value === "approved" ||
    value === "rejected" ||
    value === "cancelled"
  ) {
    return value;
  }
  throw new Error("Leave status is outside the migration check");
}

function nextStatus(move: LeaveMove): LeaveStatus {
  if (move === "send_to_hr") {
    return "pending_hr";
  }
  if (move === "approve") {
    return "approved";
  }
  if (move === "reject") {
    return "rejected";
  }
  return "cancelled";
}

export async function listLeaveEmployees(): Promise<LeaveEmployeeOption[]> {
  const result = await query<{ id: string; full_name: string }>(
    `select id::text as id, full_name
     from employees
     where deleted_at is null
     order by full_name, id`,
  );
  return result.rows.map((row) => ({ id: row.id, fullName: row.full_name }));
}

export async function leaveActorEmployeeId(email: string): Promise<string | null> {
  const result = await query<{ id: string }>(
    `select id::text as id
     from employees
     where deleted_at is null
       and work_email is not null
       and lower(work_email) = $1`,
    [email.trim().toLowerCase()],
  );
  if (result.rowCount !== 1) {
    return null;
  }
  return result.rows[0]?.id ?? null;
}

export async function applyFileLeave(actor: Actor, input: FileLeaveInput): Promise<FiledLeaveRequest> {
  if (!isLeaveOfficer(actor)) {
    throw new LeaveRequestForbiddenError("This actor cannot file leave");
  }
  const employeeId = parseId(input.employeeId, "Employee id");
  const leaveType = parseLeaveType(input.leaveType);
  const startsOn = parseDate(input.startsOn);
  const endsOn = parseDate(input.endsOn);
  if (endsOn < startsOn) {
    throw new LeaveRequestInputError("The end date is before the start date");
  }
  const inserted = await query<{
    id: string;
    employee_id: string;
    manager_id: string | null;
    status: string;
    leave_type: string;
    starts_on: string;
    ends_on: string;
  }>(
    `insert into leave_requests (
       employee_id, manager_id, leave_type, starts_on, ends_on, status
     )
     select e.id, e.manager_id, $2, $3::date, $4::date, 'pending_manager'
     from employees e
     where e.id = $1::bigint and e.deleted_at is null
     returning
       id::text as id,
       employee_id::text as employee_id,
       manager_id::text as manager_id,
       status,
       leave_type,
       starts_on::text as starts_on,
       ends_on::text as ends_on`,
    [employeeId, leaveType, startsOn, endsOn],
  );
  const row = inserted.rows[0];
  if (inserted.rowCount !== 1 || !row) {
    throw new LeaveRequestNotFoundError("Employee was not found");
  }
  if (row.status !== "pending_manager") {
    throw new Error("Filing did not keep the request pending manager");
  }
  await insertAudit(
    actor.id,
    "write",
    "leave_requests",
    row.id,
    `filed; status=pending_manager; employee=${row.employee_id}`,
  );
  return {
    id: row.id,
    employeeId: row.employee_id,
    managerId: row.manager_id,
    status: "pending_manager",
    leaveType: parseLeaveType(row.leave_type),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
  };
}

export async function fileLeaveRequest(actor: Actor, input: FileLeaveInput): Promise<FiledLeaveRequest> {
  return withTransaction(() => applyFileLeave(actor, input));
}

async function deductLeaveBalance(
  actor: Actor,
  request: RequestLock,
): Promise<void> {
  const type = parseLeaveType(request.leave_type);
  const column = BALANCE_COLUMNS[type];
  if (!column) {
    return;
  }
  const days = weekdayCount(request.starts_on, request.ends_on);
  if (days <= 0) {
    throw new LeaveRequestInputError("Approved leave must cover at least one working day");
  }
  const locked = await query<{ remaining: string }>(
    `select ${column}::text as remaining
     from leave_balances
     where employee_id = $1::bigint
     for update`,
    [request.employee_id],
  );
  const balance = locked.rows[0];
  if (locked.rowCount !== 1 || !balance) {
    throw new LeaveRequestInputError("This person has no leave balance");
  }
  if (Number(balance.remaining) < days) {
    throw new LeaveRequestInputError(
      `Not enough ${type} leave (need ${days}, have ${balance.remaining})`,
    );
  }
  const updated = await query<{ remaining: string }>(
    `update leave_balances
     set ${column} = ${column} - $2::numeric, updated_at = now()
     where employee_id = $1::bigint
     returning ${column}::text as remaining`,
    [request.employee_id, days],
  );
  const after = updated.rows[0];
  if (updated.rowCount !== 1 || !after) {
    throw new LeaveRequestInputError("This person has no leave balance");
  }
  await insertAudit(
    actor.id,
    "write",
    "leave_balances",
    request.employee_id,
    `approved leave_requests ${request.id}; ${column} -${days}; remaining=${after.remaining}`,
  );
}

export async function applyMoveLeave(actor: Actor, input: MoveLeaveInput): Promise<MovedLeaveRequest> {
  const requestId = parseId(input.requestId, "Request id");
  const move = parseMove(input.move);
  const note = parseNote(input.note);
  const locked = await query<RequestLock>(
    `select
       id::text as id,
       status,
       manager_id::text as manager_id,
       employee_id::text as employee_id,
       leave_type,
       starts_on::text as starts_on,
       ends_on::text as ends_on
     from leave_requests
     where id = $1::bigint
     for update`,
    [requestId],
  );
  const current = locked.rows[0];
  if (locked.rowCount !== 1 || !current) {
    throw new LeaveRequestNotFoundError();
  }
  const status = leaveStatus(current.status);
  const actorEmployeeId = await leaveActorEmployeeId(actor.email);
  const allowed = leaveMovesFor(
    actor,
    { status, managerId: current.manager_id },
    actorEmployeeId,
  );
  if (!allowed.includes(move) || (move === "approve" && actor.role === "EMPLOYEE")) {
    throw new LeaveRequestForbiddenError("This actor cannot move this leave request");
  }
  if (move === "reject" && note === null) {
    throw new LeaveRequestInputError("A rejection needs a typed reason.");
  }
  if (move === "approve" && status !== "pending_hr") {
    throw new LeaveRequestForbiddenError("This actor cannot move this leave request");
  }
  if (move === "send_to_hr" && status !== "pending_manager") {
    throw new LeaveRequestForbiddenError("This actor cannot move this leave request");
  }
  if (move === "approve") {
    await deductLeaveBalance(actor, current);
  }
  const statusAfter = nextStatus(move);
  const writeManagerNote = status === "pending_manager";
  const updated = await query<MovedRow>(
    writeManagerNote
      ? `update leave_requests
         set status = $2,
             manager_note = coalesce($3, manager_note),
             updated_at = now()
         where id = $1::bigint and status = $4
         returning id::text as id, status, manager_note, hr_note`
      : `update leave_requests
         set status = $2,
             hr_note = coalesce($3, hr_note),
             updated_at = now()
         where id = $1::bigint and status = $4
         returning id::text as id, status, manager_note, hr_note`,
    [requestId, statusAfter, note, status],
  );
  const row = updated.rows[0];
  if (updated.rowCount !== 1 || !row) {
    throw new LeaveRequestForbiddenError("This leave request was not in that status");
  }
  const storedStatus = leaveStatus(row.status);
  await insertAudit(
    actor.id,
    "write",
    "leave_requests",
    row.id,
    `status ${status} to ${storedStatus}`,
  );
  return {
    id: row.id,
    status: storedStatus,
    managerNote: row.manager_note,
    hrNote: row.hr_note,
  };
}

export async function moveLeaveRequest(actor: Actor, input: MoveLeaveInput): Promise<MovedLeaveRequest> {
  return withTransaction(() => applyMoveLeave(actor, input));
}
