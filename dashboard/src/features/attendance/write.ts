import type { Actor } from "@/shell/actor";
import { insertAudit } from "@/shell/audit";
import { withTransaction, type Sql } from "@/shell/db";
import {
  AttendanceError,
  assertCanCorrectAttendance,
  assertCheckOutNotBeforeCheckIn,
  parseAsciiText,
  parseNetHours,
  parseOptionalInstant,
  parseReason,
  parseRecordId,
  parseSource,
  parseStatus,
  toDateTimeLocal,
  type AttendanceSource,
  type AttendanceStatus,
} from "./rules";

export type CorrectionInput = {
  recordId: string;
  checkIn: string | null;
  checkOut: string | null;
  netHours: string | null;
  source: string | null;
  note: string | null;
  status: string | null;
  reason: string | null;
};

export type BreakInput = {
  recordId: string;
  startedAt: string | null;
  endedAt: string | null;
  note: string | null;
};

type PreparedCorrection = {
  recordId: string;
  submittedIn: Date | null;
  submittedOut: Date | null;
  netHours: string | null;
  source: AttendanceSource;
  note: string | null;
  status: AttendanceStatus;
  reason: string;
};

type StoredRecord = {
  id: string;
  employeeId: string;
  workDate: string;
  checkIn: Date | null;
  checkOut: Date | null;
  netHours: string | null;
  source: AttendanceSource;
  note: string | null;
  status: AttendanceStatus;
};

type FieldChange = {
  field: "check_in" | "check_out" | "net_hours" | "source" | "note" | "status";
  previous: string | null;
  next: string | null;
};

type LockedRow = {
  id: string;
  employee_id: string;
  work_date: string;
  check_in: Date | string | null;
  check_out: Date | string | null;
  net_hours: string | null;
  source: AttendanceSource;
  note: string | null;
  status: AttendanceStatus;
};

function asDate(value: Date | string | null): Date | null {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function changedInstant(current: Date | null, submitted: Date | null): Date | null {
  if (submitted === null) {
    return null;
  }
  if (
    current &&
    toDateTimeLocal(current.toISOString()) === toDateTimeLocal(submitted.toISOString())
  ) {
    return null;
  }
  return submitted;
}

function prepareCorrection(actor: Actor, input: CorrectionInput): PreparedCorrection {
  assertCanCorrectAttendance(actor);
  const submittedIn = parseOptionalInstant(input.checkIn);
  const submittedOut = parseOptionalInstant(input.checkOut);
  assertCheckOutNotBeforeCheckIn(submittedIn, submittedOut);
  return {
    recordId: parseRecordId(input.recordId),
    submittedIn,
    submittedOut,
    netHours: parseNetHours(input.netHours),
    source: parseSource(input.source),
    note: parseAsciiText(input.note, "Note"),
    status: parseStatus(input.status),
    reason: parseReason(input.reason),
  };
}

async function lockRecord(tx: Sql, recordId: string): Promise<StoredRecord> {
  const result = await tx.query<LockedRow>(
    `select
       id::text as id,
       employee_id::text as employee_id,
       to_char(work_date, 'YYYY-MM-DD') as work_date,
       check_in,
       check_out,
       net_hours::text as net_hours,
       source,
       note,
       status
     from attendance_records
     where id = $1::bigint
     for update`,
    [recordId],
  );
  const row = result.rows[0];
  if (!row) {
    throw new AttendanceError("Attendance record was not found");
  }
  return {
    id: row.id,
    employeeId: row.employee_id,
    workDate: row.work_date,
    checkIn: asDate(row.check_in),
    checkOut: asDate(row.check_out),
    netHours: row.net_hours,
    source: row.source,
    note: row.note,
    status: row.status,
  };
}

export async function applyAttendanceCorrection(
  tx: Sql,
  actor: Actor,
  input: CorrectionInput,
): Promise<{ workDate: string }> {
  const prepared = prepareCorrection(actor, input);
  const current = await lockRecord(tx, prepared.recordId);
  const nextCheckIn = changedInstant(current.checkIn, prepared.submittedIn);
  const nextCheckOut = changedInstant(current.checkOut, prepared.submittedOut);
  assertCheckOutNotBeforeCheckIn(
    nextCheckIn ?? current.checkIn,
    nextCheckOut ?? current.checkOut,
  );
  const hoursChanged =
    prepared.netHours !== null &&
    (current.netHours === null || Number(current.netHours) !== Number(prepared.netHours));
  const noteChanged = prepared.note !== null && prepared.note !== current.note;
  const changes: FieldChange[] = [];
  if (nextCheckIn) {
    changes.push({
      field: "check_in",
      previous: current.checkIn ? current.checkIn.toISOString() : null,
      next: nextCheckIn.toISOString(),
    });
  }
  if (nextCheckOut) {
    changes.push({
      field: "check_out",
      previous: current.checkOut ? current.checkOut.toISOString() : null,
      next: nextCheckOut.toISOString(),
    });
  }
  if (hoursChanged) {
    changes.push({
      field: "net_hours",
      previous: current.netHours,
      next: prepared.netHours,
    });
  }
  if (current.source !== prepared.source) {
    changes.push({
      field: "source",
      previous: current.source,
      next: prepared.source,
    });
  }
  if (noteChanged) {
    changes.push({
      field: "note",
      previous: current.note,
      next: prepared.note,
    });
  }
  if (current.status !== prepared.status) {
    changes.push({
      field: "status",
      previous: current.status,
      next: prepared.status,
    });
  }
  if (changes.length === 0) {
    throw new AttendanceError("No attendance field changed");
  }

  for (const change of changes) {
    await tx.query(
      `insert into attendance_corrections (
         attendance_record_id, employee_id, field_name, previous_value, new_value, reason, corrected_by
       ) values ($1::bigint, $2::bigint, $3, $4, $5, $6, $7)`,
      [
        current.id,
        current.employeeId,
        change.field,
        change.previous,
        change.next,
        prepared.reason,
        actor.id,
      ],
    );
  }

  await tx.query(
    `insert into attendance_records (
       employee_id, work_date, check_in, check_out, net_hours, source, note, status, updated_at
     ) values (
       $1::bigint, $2::date, $3::timestamptz, $4::timestamptz, $5::numeric, $6, $7, $8, now()
     )
     on conflict (employee_id, work_date) do update set
       check_in = coalesce(excluded.check_in, attendance_records.check_in),
       check_out = coalesce(excluded.check_out, attendance_records.check_out),
       net_hours = coalesce(excluded.net_hours, attendance_records.net_hours),
       source = excluded.source,
       note = coalesce(excluded.note, attendance_records.note),
       status = excluded.status,
       updated_at = now()`,
    [
      current.employeeId,
      current.workDate,
      nextCheckIn,
      nextCheckOut,
      hoursChanged ? prepared.netHours : null,
      prepared.source,
      noteChanged ? prepared.note : null,
      prepared.status,
    ],
  );

  await insertAudit(
    actor.id,
    "write",
    "attendance_records",
    current.id,
    `corrected ${changes.map((change) => change.field).join(", ")}`,
  );
  return { workDate: current.workDate };
}

export async function correctAttendance(
  actor: Actor,
  input: CorrectionInput,
): Promise<{ workDate: string }> {
  prepareCorrection(actor, input);
  return withTransaction((tx) => applyAttendanceCorrection(tx, actor, input));
}

function prepareBreak(actor: Actor, input: BreakInput): {
  recordId: string;
  startedAt: Date;
  endedAt: Date | null;
  note: string | null;
} {
  assertCanCorrectAttendance(actor);
  const startedAt = parseOptionalInstant(input.startedAt);
  if (!startedAt) {
    throw new AttendanceError("Break start is required");
  }
  const endedAt = parseOptionalInstant(input.endedAt);
  if (endedAt && endedAt.getTime() < startedAt.getTime()) {
    throw new AttendanceError("Break end cannot be earlier than the start");
  }
  return {
    recordId: parseRecordId(input.recordId),
    startedAt,
    endedAt,
    note: parseAsciiText(input.note, "Note"),
  };
}

export async function applyAttendanceBreak(
  tx: Sql,
  actor: Actor,
  input: BreakInput,
): Promise<{ workDate: string; inserted: boolean }> {
  const prepared = prepareBreak(actor, input);
  const current = await lockRecord(tx, prepared.recordId);
  const inserted = await tx.query<{ id: string }>(
    `insert into attendance_breaks (attendance_record_id, started_at, ended_at, note)
     select $1::bigint, $2::timestamptz, $3::timestamptz, $4
     where not exists (
       select 1
       from attendance_breaks
       where attendance_record_id = $1::bigint
         and started_at = $2::timestamptz
     )
     returning id::text`,
    [current.id, prepared.startedAt, prepared.endedAt, prepared.note],
  );
  if (inserted.rows.length === 0) {
    return { workDate: current.workDate, inserted: false };
  }
  await insertAudit(
    actor.id,
    "write",
    "attendance_records",
    current.id,
    `break ${prepared.startedAt.toISOString()}`,
  );
  return { workDate: current.workDate, inserted: true };
}

export async function addAttendanceBreak(
  actor: Actor,
  input: BreakInput,
): Promise<{ workDate: string; inserted: boolean }> {
  prepareBreak(actor, input);
  return withTransaction((tx) => applyAttendanceBreak(tx, actor, input));
}
