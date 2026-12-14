import { query } from "@/shell/db";
import {
  ATTENDANCE_STATUSES,
  type AttendanceSource,
  type AttendanceStatus,
  parseWorkDate,
} from "./rules";

export type AttendanceBreak = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  note: string | null;
};

export type AttendanceRegisterRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  checkIn: string | null;
  checkOut: string | null;
  netHours: string | null;
  source: AttendanceSource;
  note: string | null;
  status: AttendanceStatus;
  breaks: AttendanceBreak[];
};

export type EmployeeAttendanceRow = AttendanceRegisterRow & {
  workDate: string;
};

export type AttendanceSummary = {
  recorded: number;
  counts: Record<AttendanceStatus, number>;
};

export type AttendanceRegister = {
  workDate: string;
  rows: AttendanceRegisterRow[];
  summary: AttendanceSummary;
  activeHeadcount: number;
};

type RecordRow = {
  id: string;
  employee_id: string;
  full_name: string;
  check_in: Date | string | null;
  check_out: Date | string | null;
  net_hours: string | null;
  source: AttendanceSource;
  note: string | null;
  status: AttendanceStatus;
};

type HistoryRecordRow = RecordRow & {
  work_date: string;
};

type BreakRow = {
  id: string;
  attendance_record_id: string;
  started_at: Date | string;
  ended_at: Date | string | null;
  note: string | null;
};

type SummaryRow = {
  recorded: number;
  present: number;
  late: number;
  early_departure: number;
  approved_leave: number;
  sick_leave_verified: number;
  sick_leave_pending: number;
  casual_leave: number;
  absent_lwop: number;
  unauthorized_absence: number;
  pending_hr_review: number;
};

const SUMMARY_COLUMNS: Record<AttendanceStatus, keyof SummaryRow> = {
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

export function emptySummary(): AttendanceSummary {
  const counts = {} as Record<AttendanceStatus, number>;
  for (const status of ATTENDANCE_STATUSES) {
    counts[status] = 0;
  }
  return { recorded: 0, counts };
}

function instant(value: Date | string | null): string | null {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

function mapSummary(row: SummaryRow): AttendanceSummary {
  const counts = {} as Record<AttendanceStatus, number>;
  for (const status of ATTENDANCE_STATUSES) {
    counts[status] = Number(row[SUMMARY_COLUMNS[status]] ?? 0);
  }
  return { recorded: Number(row.recorded ?? 0), counts };
}

function toRegisterRow(
  row: RecordRow,
  breaksByRecord: Map<string, AttendanceBreak[]>,
): AttendanceRegisterRow {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.full_name,
    checkIn: instant(row.check_in),
    checkOut: instant(row.check_out),
    netHours: row.net_hours,
    source: row.source,
    note: row.note,
    status: row.status,
    breaks: breaksByRecord.get(row.id) ?? [],
  };
}

async function breaksFor(ids: string[]): Promise<Map<string, AttendanceBreak[]>> {
  const breaks = ids.length
    ? await query<BreakRow>(
        `select
           id::text as id,
           attendance_record_id::text as attendance_record_id,
           started_at,
           ended_at,
           note
         from attendance_breaks
         where attendance_record_id = any($1::bigint[])
         order by started_at, id`,
        [ids],
      )
    : { rows: [] as BreakRow[] };

  const breaksByRecord = new Map<string, AttendanceBreak[]>();
  for (const row of breaks.rows) {
    const startedAt = instant(row.started_at);
    if (!startedAt) {
      continue;
    }
    const list = breaksByRecord.get(row.attendance_record_id) ?? [];
    list.push({
      id: row.id,
      startedAt,
      endedAt: instant(row.ended_at),
      note: row.note,
    });
    breaksByRecord.set(row.attendance_record_id, list);
  }
  return breaksByRecord;
}

export async function readAttendanceRegister(workDate: string): Promise<AttendanceRegister> {
  const date = parseWorkDate(workDate);
  const records = await query<RecordRow>(
    `select
       r.id::text as id,
       r.employee_id::text as employee_id,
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
    [date],
  );
  const summary = await query<SummaryRow>(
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
    [date],
  );
  const headcount = await query<{ active_headcount: number }>(
    `select count(*)::int as active_headcount
     from employees
     where status = 'active'
       and deleted_at is null`,
  );

  const breaksByRecord = await breaksFor(records.rows.map((row) => row.id));

  return {
    workDate: date,
    rows: records.rows.map((row) => toRegisterRow(row, breaksByRecord)),
    summary: summary.rows[0] ? mapSummary(summary.rows[0]) : emptySummary(),
    activeHeadcount: Number(headcount.rows[0]?.active_headcount ?? 0),
  };
}

export async function readEmployeeAttendance(employeeId: string): Promise<EmployeeAttendanceRow[]> {
  if (!/^[1-9]\d*$/.test(employeeId)) {
    return [];
  }
  const records = await query<HistoryRecordRow>(
    `select
       r.id::text as id,
       r.employee_id::text as employee_id,
       e.full_name,
       to_char(r.work_date, 'YYYY-MM-DD') as work_date,
       r.check_in,
       r.check_out,
       r.net_hours::text as net_hours,
       r.source,
       r.note,
       r.status
     from attendance_records r
     join employees e on e.id = r.employee_id
     where r.employee_id = $1::bigint
     order by r.work_date desc, r.id desc
     limit 14`,
    [employeeId],
  );
  const breaksByRecord = await breaksFor(records.rows.map((row) => row.id));
  return records.rows.map((row) => ({
    ...toRegisterRow(row, breaksByRecord),
    workDate: row.work_date,
  }));
}
