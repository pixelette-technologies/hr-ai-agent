import {
  actorFromSession,
  canChangeDirectory,
  MissingSessionError,
  type Actor,
  type Role,
} from "../../shell/actor";
import { insertAudit } from "../../shell/audit";
import { query, withTransaction } from "../../shell/db";
import {
  isDirectoryRole,
  isDirectoryStatus,
  type DirectoryStatus,
} from "./query";

export class DirectoryDeniedError extends Error {
  constructor() {
    super("This actor cannot change the directory");
    this.name = "DirectoryDeniedError";
  }
}

export class DirectoryWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DirectoryWriteError";
  }
}

export type DirectoryInput = {
  fullName: string;
  workEmail: string | null;
  slackUserId: string | null;
  role: string;
  managerId: string | null;
  startDate: string | null;
  status: string;
};

type CleanDirectoryInput = {
  fullName: string;
  workEmail: string | null;
  slackUserId: string | null;
  role: Role;
  managerId: string | null;
  startDate: string | null;
  status: DirectoryStatus;
};

type PgError = {
  code?: string;
  constraint?: string;
};

// The shell records who decision 1 named. A caller-supplied flag is not the permission.
export function requireDirectoryActor(actor: Actor | null | undefined): Actor {
  if (!actor?.email) {
    throw new DirectoryDeniedError();
  }
  try {
    const canonical = actorFromSession(actor.email);
    if (!canChangeDirectory(canonical)) {
      throw new DirectoryDeniedError();
    }
    return canonical;
  } catch (error) {
    if (error instanceof DirectoryDeniedError || error instanceof MissingSessionError) {
      throw new DirectoryDeniedError();
    }
    throw error;
  }
}

export function readDirectoryInput(formData: FormData): DirectoryInput {
  return {
    fullName: String(formData.get("fullName") ?? ""),
    workEmail: String(formData.get("workEmail") ?? ""),
    slackUserId: String(formData.get("slackUserId") ?? ""),
    role: String(formData.get("role") ?? ""),
    managerId: String(formData.get("managerId") ?? ""),
    startDate: String(formData.get("startDate") ?? ""),
    status: String(formData.get("status") ?? ""),
  };
}

export function validateDirectoryInput(input: DirectoryInput): CleanDirectoryInput {
  const fullName = input.fullName.trim();
  if (!fullName) {
    throw new DirectoryWriteError("Name is required");
  }

  const role = input.role.trim();
  if (!isDirectoryRole(role)) {
    throw new DirectoryWriteError("Role must be ADMIN, HR, CEO, MANAGER, or EMPLOYEE");
  }

  const status = input.status.trim();
  if (!isDirectoryStatus(status)) {
    throw new DirectoryWriteError("Status must be active or left");
  }

  return {
    fullName,
    workEmail: parseEmail(input.workEmail),
    slackUserId: parseSlack(input.slackUserId),
    role,
    managerId: parseOptionalId(input.managerId, "Manager is not on the working list"),
    startDate: parseStartDate(input.startDate),
    status,
  };
}

export async function createEmployee(actor: Actor, input: DirectoryInput): Promise<string> {
  const writer = requireDirectoryActor(actor);
  const clean = validateDirectoryInput(input);
  return inDirectoryWrite(async () => {
    await assertEmailAvailable(clean.workEmail, null);
    await assertSlackAvailable(clean.slackUserId, null);
    await assertManagerListed(clean.managerId);
    const inserted = await query<{ id: string }>(
      `insert into employees (
         full_name, work_email, slack_user_id, role, manager_id, start_date, status, updated_at
       ) values ($1, $2, $3, $4, $5::bigint, $6::date, $7, now())
       returning id::text as id`,
      [
        clean.fullName,
        clean.workEmail,
        clean.slackUserId,
        clean.role,
        clean.managerId,
        clean.startDate,
        clean.status,
      ],
    );
    const id = inserted.rows[0]?.id;
    if (!id) {
      throw new DirectoryWriteError("The directory could not be saved.");
    }
    await query(
      `insert into leave_balances (
         employee_id, sick_days, casual_days, annual_days, paternity_days, probation, balance_year
       ) values ($1::bigint, 8, 10, 14, 5, false, extract(year from timezone('Asia/Karachi', now()))::int)`,
      [id],
    );
    await insertAudit(writer.id, "write", "employees", id, "created");
    return id;
  });
}

export async function updateEmployee(
  actor: Actor,
  employeeId: string,
  input: DirectoryInput,
): Promise<void> {
  const writer = requireDirectoryActor(actor);
  const id = parseEmployeeId(employeeId);
  const clean = validateDirectoryInput(input);
  await inDirectoryWrite(async () => {
    await assertEmailAvailable(clean.workEmail, id);
    await assertSlackAvailable(clean.slackUserId, id);
    await assertManagerListed(clean.managerId);
    const updated = await query<{ id: string }>(
      `update employees
       set full_name = $2,
           work_email = $3,
           slack_user_id = $4,
           role = $5,
           manager_id = $6::bigint,
           start_date = $7::date,
           status = $8,
           updated_at = now()
       where id = $1::bigint
         and deleted_at is null
       returning id::text as id`,
      [
        id,
        clean.fullName,
        clean.workEmail,
        clean.slackUserId,
        clean.role,
        clean.managerId,
        clean.startDate,
        clean.status,
      ],
    );
    if (!updated.rows[0]) {
      throw new DirectoryWriteError("That person is not on the working list");
    }
    await insertAudit(writer.id, "write", "employees", id, "updated");
  });
}

export async function markLeft(actor: Actor, employeeId: string): Promise<void> {
  const writer = requireDirectoryActor(actor);
  const id = parseEmployeeId(employeeId);
  await inDirectoryWrite(async () => {
    const updated = await query<{ id: string }>(
      `update employees
       set status = 'left', updated_at = now()
       where id = $1::bigint
         and deleted_at is null
       returning id::text as id`,
      [id],
    );
    if (!updated.rows[0]) {
      throw new DirectoryWriteError("That person is not on the working list");
    }
    await insertAudit(writer.id, "write", "employees", id, "marked left");
  });
}

export async function softDeleteEmployee(actor: Actor, employeeId: string): Promise<void> {
  const writer = requireDirectoryActor(actor);
  const id = parseEmployeeId(employeeId);
  await inDirectoryWrite(async () => {
    const updated = await query<{ id: string }>(
      `update employees
       set deleted_at = now(), updated_at = now()
       where id = $1::bigint
         and deleted_at is null
       returning id::text as id`,
      [id],
    );
    if (!updated.rows[0]) {
      throw new DirectoryWriteError("That person is not on the working list");
    }
    await insertAudit(writer.id, "write", "employees", id, "soft-deleted");
  });
}

function parseEmail(value: string | null): string | null {
  const email = (value ?? "").trim();
  if (!email) {
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DirectoryWriteError("Work email is not valid");
  }
  return email;
}

function parseSlack(value: string | null): string | null {
  const slack = (value ?? "").trim();
  if (!slack) {
    return null;
  }
  if (/\s/.test(slack)) {
    throw new DirectoryWriteError("Slack user id is not valid");
  }
  return slack;
}

function parseStartDate(value: string | null): string | null {
  const text = (value ?? "").trim();
  if (!text) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) {
    throw new DirectoryWriteError("Start date must be a real date");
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
    throw new DirectoryWriteError("Start date must be a real date");
  }
  return text;
}

function parseOptionalId(value: string | null, message: string): string | null {
  const id = (value ?? "").trim();
  if (!id) {
    return null;
  }
  if (!isEmployeeId(id)) {
    throw new DirectoryWriteError(message);
  }
  return id;
}

function parseEmployeeId(value: string): string {
  const id = value.trim();
  if (!isEmployeeId(id)) {
    throw new DirectoryWriteError("That person is not on the working list");
  }
  return id;
}

function isEmployeeId(value: string): boolean {
  return /^[1-9][0-9]{0,17}$/.test(value);
}

async function assertEmailAvailable(email: string | null, employeeId: string | null): Promise<void> {
  if (!email) {
    return;
  }
  const existing = await query<{ id: string }>(
    `select id::text as id
     from employees
     where deleted_at is null
       and work_email is not null
       and lower(work_email) = lower($1)
       and ($2::bigint is null or id <> $2::bigint)
     limit 1`,
    [email, employeeId],
  );
  if (existing.rows[0]) {
    throw new DirectoryWriteError("Work email is already in use");
  }
}

async function assertSlackAvailable(slack: string | null, employeeId: string | null): Promise<void> {
  if (!slack) {
    return;
  }
  const existing = await query<{ id: string }>(
    `select id::text as id
     from employees
     where deleted_at is null
       and slack_user_id is not null
       and slack_user_id = $1
       and ($2::bigint is null or id <> $2::bigint)
     limit 1`,
    [slack, employeeId],
  );
  if (existing.rows[0]) {
    throw new DirectoryWriteError("Slack user id is already in use");
  }
}

async function assertManagerListed(managerId: string | null): Promise<void> {
  if (!managerId) {
    return;
  }
  const manager = await query<{ id: string }>(
    `select id::text as id
     from employees
     where id = $1::bigint
       and deleted_at is null`,
    [managerId],
  );
  if (!manager.rows[0]) {
    throw new DirectoryWriteError("Manager is not on the working list");
  }
}

async function inDirectoryWrite<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await withTransaction(fn);
  } catch (error) {
    throw mapWriteError(error);
  }
}

function mapWriteError(error: unknown): Error {
  if (error instanceof DirectoryWriteError || error instanceof DirectoryDeniedError) {
    return error;
  }
  const pg = asPgError(error);
  if (pg?.code === "23505") {
    if (pg.constraint === "employees_work_email_uidx") {
      return new DirectoryWriteError("Work email is already in use");
    }
    if (pg.constraint === "employees_slack_user_id_uidx") {
      return new DirectoryWriteError("Slack user id is already in use");
    }
    return new DirectoryWriteError("That value is already in use");
  }
  if (pg?.code === "23503") {
    return new DirectoryWriteError("Manager is not on the working list");
  }
  if (pg?.code === "23514") {
    return new DirectoryWriteError("Role or status is not allowed");
  }
  if (pg?.code === "22007" || pg?.code === "22008") {
    return new DirectoryWriteError("Start date must be a real date");
  }
  return error instanceof Error ? error : new DirectoryWriteError("The directory could not be saved.");
}

function asPgError(error: unknown): PgError | null {
  if (typeof error === "object" && error && "code" in error) {
    return error as PgError;
  }
  return null;
}
