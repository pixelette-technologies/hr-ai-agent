import { query } from "../../shell/db";

export const LEAVE_TYPES = ["sick", "casual", "emergency", "other", "annual", "paternity"] as const;
const LEAVE_STATUSES = [
  "pending_manager",
  "pending_hr",
  "approved",
  "rejected",
  "cancelled",
] as const;

export type LeaveType = (typeof LEAVE_TYPES)[number];
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export type LeaveRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  leaveType: LeaveType;
  startsOn: string;
  endsOn: string;
  status: LeaveStatus;
  managerId: string | null;
  managerName: string | null;
  managerNote: string | null;
  hrNote: string | null;
};

type LeaveRequestRow = {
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
};

function leaveType(value: string): LeaveType {
  if ((LEAVE_TYPES as readonly string[]).includes(value)) {
    return value as LeaveType;
  }
  throw new Error("Leave type is outside the migration check");
}

function leaveStatus(value: string): LeaveStatus {
  if ((LEAVE_STATUSES as readonly string[]).includes(value)) {
    return value as LeaveStatus;
  }
  throw new Error("Leave status is outside the migration check");
}

function mapRequest(row: LeaveRequestRow): LeaveRequest {
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    leaveType: leaveType(row.leave_type),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: leaveStatus(row.status),
    managerId: row.manager_id,
    managerName: row.manager_name,
    managerNote: row.manager_note,
    hrNote: row.hr_note,
  };
}

export async function listLeaveRequests(): Promise<LeaveRequest[]> {
  const result = await query<LeaveRequestRow>(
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
  return result.rows.map(mapRequest);
}
