import { query } from "./db";

export type WorkingEmployee = {
  id: string;
  fullName: string;
};

export async function readWorkingEmployees(): Promise<WorkingEmployee[]> {
  const result = await query<{ id: string; full_name: string }>(
    `select id::text as id, full_name
     from employees
     where deleted_at is null
     order by id`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
  }));
}
