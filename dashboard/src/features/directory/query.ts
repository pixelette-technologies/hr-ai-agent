import type { Role } from "../../shell/actor";
import { query } from "../../shell/db";

export const DIRECTORY_ROLES = ["ADMIN", "HR", "CEO", "MANAGER", "EMPLOYEE"] as const satisfies readonly Role[];

export const DIRECTORY_STATUSES = ["active", "left"] as const;

export type DirectoryStatus = (typeof DIRECTORY_STATUSES)[number];

export type DirectoryPerson = {
  id: string;
  fullName: string;
  workEmail: string | null;
  slackUserId: string | null;
  role: Role;
  managerId: string | null;
  managerName: string | null;
  startDate: string | null;
  status: DirectoryStatus;
};

type EmployeeRow = {
  id: string;
  full_name: string;
  work_email: string | null;
  slack_user_id: string | null;
  role: string;
  manager_id: string | null;
  manager_name: string | null;
  start_date: string | null;
  status: string;
  on_working_list?: boolean;
};

const EMPLOYEE_COLUMNS = `e.id::text as id,
       e.full_name,
       e.work_email,
       e.slack_user_id,
       e.role,
       e.manager_id::text as manager_id,
       m.full_name as manager_name,
       to_char(e.start_date, 'YYYY-MM-DD') as start_date,
       e.status`;

function toDirectoryPerson(row: EmployeeRow): DirectoryPerson {
  if (!isDirectoryRole(row.role) || !isDirectoryStatus(row.status)) {
    throw new Error("Stored employee role or status is not allowed");
  }
  return {
    id: row.id,
    fullName: row.full_name,
    workEmail: row.work_email,
    slackUserId: row.slack_user_id,
    role: row.role,
    managerId: row.manager_id,
    managerName: row.manager_name,
    startDate: row.start_date,
    status: row.status,
  };
}

export function isDirectoryRole(value: string): value is Role {
  return (DIRECTORY_ROLES as readonly string[]).includes(value);
}

export function isDirectoryStatus(value: string): value is DirectoryStatus {
  return (DIRECTORY_STATUSES as readonly string[]).includes(value);
}

export async function listWorkingDirectory(): Promise<DirectoryPerson[]> {
  const result = await query<EmployeeRow>(
    `select
       ${EMPLOYEE_COLUMNS}
     from employees e
     left join employees m on m.id = e.manager_id
     where e.deleted_at is null
     order by e.full_name asc, e.id asc`,
  );

  return result.rows.map(toDirectoryPerson);
}

export async function readDirectoryPerson(
  employeeId: string,
): Promise<(DirectoryPerson & { onWorkingList: boolean }) | null> {
  if (!/^[1-9]\d*$/.test(employeeId)) {
    return null;
  }
  const result = await query<EmployeeRow>(
    `select
       ${EMPLOYEE_COLUMNS},
       (e.deleted_at is null) as on_working_list
     from employees e
     left join employees m on m.id = e.manager_id
     where e.id = $1::bigint`,
    [employeeId],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    ...toDirectoryPerson(row),
    onWorkingList: row.on_working_list === true,
  };
}
