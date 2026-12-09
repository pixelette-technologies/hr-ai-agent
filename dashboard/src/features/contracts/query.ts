import { query } from "@/shell/db";
import { closedAtValue, isContractStatus, type ContractStatus } from "./status";

export type ContractRequest = {
  id: string;
  employeeId: string | null;
  employeeName: string | null;
  subject: string;
  status: ContractStatus;
  driveLink: string | null;
  closedAt: string | null;
};

type ContractRow = {
  id: string;
  employee_id: string | null;
  employee_name: string | null;
  subject: string;
  status: string;
  drive_link: string | null;
  closed_at: Date | string | null;
};

export async function listContractRequests(): Promise<ContractRequest[]> {
  const result = await query<ContractRow>(
    `select
       c.id::text as id,
       c.employee_id::text as employee_id,
       e.full_name as employee_name,
       c.subject,
       c.status,
       c.drive_link,
       c.closed_at
     from contract_requests c
     left join employees e on e.id = c.employee_id
     order by
       (c.status = 'open') desc,
       case when c.status = 'open' then c.created_at end asc nulls last,
       c.created_at desc,
       c.id asc`,
  );

  return result.rows.map((row) => {
    if (!isContractStatus(row.status)) {
      throw new Error("Contract status is not allowed");
    }
    return {
      id: row.id,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      subject: row.subject,
      status: row.status,
      driveLink: row.drive_link,
      closedAt: closedAtValue(row.closed_at),
    };
  });
}
