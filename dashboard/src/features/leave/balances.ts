import { canEditLeaveBalances, type Actor } from "../../shell/actor";
import { insertAudit } from "../../shell/audit";
import { query, withTransaction } from "../../shell/db";

const DAY = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/;
const EMPLOYEE_ID = /^[1-9]\d{0,18}$/;

export class LeaveBalanceForbiddenError extends Error {
  constructor() {
    super("Leave balances cannot be edited by this actor");
    this.name = "LeaveBalanceForbiddenError";
  }
}

export class LeaveBalanceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaveBalanceInputError";
  }
}

export class LeaveBalanceNotFoundError extends Error {
  constructor() {
    super("This person has no leave balance");
    this.name = "LeaveBalanceNotFoundError";
  }
}

export type LeaveBalance = {
  employeeId: string;
  employeeName: string;
  sickDays: string;
  casualDays: string;
  annualDays: string;
  paternityDays: string;
  probation: boolean;
};

export type StoredLeaveBalance = {
  employeeId: string;
  sickDays: string;
  casualDays: string;
  annualDays: string;
  paternityDays: string;
  probation: boolean;
};

export type LeaveBalanceWrite = {
  employeeId: string;
  probation?: boolean;
  sickDays?: string;
  casualDays?: string;
  annualDays?: string;
  paternityDays?: string;
};

export type SaveLeaveBalanceState = { ok: true } | { ok: false; message: string };

type BalanceListRow = {
  employee_id: string;
  employee_name: string;
  sick_days: string;
  casual_days: string;
  annual_days: string;
  paternity_days: string;
  probation: boolean;
};

type StoredRow = {
  employee_id: string;
  sick_days: string;
  casual_days: string;
  annual_days: string;
  paternity_days: string;
  probation: boolean;
};

type ParsedWrite =
  | { kind: "probation"; employeeId: string; probation: boolean }
  | {
      kind: "days";
      employeeId: string;
      sickDays: string;
      casualDays: string;
      annualDays: string;
      paternityDays: string;
    };

function parseEmployeeId(value: string): string {
  const trimmed = value.trim();
  if (!EMPLOYEE_ID.test(trimmed)) {
    throw new LeaveBalanceInputError("Employee id is required");
  }
  return trimmed;
}

function parseDays(value: string, label: string): string {
  const trimmed = value.trim();
  if (!DAY.test(trimmed)) {
    throw new LeaveBalanceInputError(`${label} must be a number from 0 to 999.99`);
  }
  return trimmed;
}

function classify(input: LeaveBalanceWrite): ParsedWrite {
  const employeeId = parseEmployeeId(input.employeeId);
  const hasSick = input.sickDays !== undefined;
  const hasCasual = input.casualDays !== undefined;
  const hasAnnual = input.annualDays !== undefined;
  const hasPaternity = input.paternityDays !== undefined;
  const hasDays = hasSick || hasCasual || hasAnnual || hasPaternity;
  const hasProbation = input.probation !== undefined;
  if (hasProbation && hasDays) {
    throw new LeaveBalanceInputError("Save days and probation separately");
  }
  if (hasProbation) {
    if (typeof input.probation !== "boolean") {
      throw new LeaveBalanceInputError("Probation must be yes or no");
    }
    return { kind: "probation", employeeId, probation: input.probation };
  }
  if (!hasSick || !hasCasual || !hasAnnual || !hasPaternity) {
    throw new LeaveBalanceInputError(
      "Set sick days, casual days, annual days, and paternity days",
    );
  }
  return {
    kind: "days",
    employeeId,
    sickDays: parseDays(input.sickDays ?? "", "Sick days"),
    casualDays: parseDays(input.casualDays ?? "", "Casual days"),
    annualDays: parseDays(input.annualDays ?? "", "Annual days"),
    paternityDays: parseDays(input.paternityDays ?? "", "Paternity days"),
  };
}

function mapStored(row: StoredRow): StoredLeaveBalance {
  return {
    employeeId: row.employee_id,
    sickDays: row.sick_days,
    casualDays: row.casual_days,
    annualDays: row.annual_days,
    paternityDays: row.paternity_days,
    probation: row.probation,
  };
}

function auditDetail(parsed: ParsedWrite, stored: StoredLeaveBalance): string {
  if (parsed.kind === "probation") {
    return (
      `probation=${stored.probation ? "true" : "false"}; ` +
      `sick_days=${stored.sickDays}; casual_days=${stored.casualDays}; ` +
      `annual_days=${stored.annualDays}; paternity_days=${stored.paternityDays}; ` +
      `day counts unchanged`
    );
  }
  return (
    `sick_days=${stored.sickDays}; casual_days=${stored.casualDays}; ` +
    `annual_days=${stored.annualDays}; paternity_days=${stored.paternityDays}; ` +
    `probation unchanged`
  );
}

export async function listLeaveBalances(): Promise<LeaveBalance[]> {
  const result = await query<BalanceListRow>(
    `select
       b.employee_id::text as employee_id,
       e.full_name as employee_name,
       b.sick_days::text as sick_days,
       b.casual_days::text as casual_days,
       b.annual_days::text as annual_days,
       b.paternity_days::text as paternity_days,
       b.probation
     from leave_balances b
     join employees e on e.id = b.employee_id
     where e.deleted_at is null
     order by e.full_name, b.employee_id`,
  );
  return result.rows.map((row) => ({
    employeeId: row.employee_id,
    employeeName: row.employee_name,
    sickDays: row.sick_days,
    casualDays: row.casual_days,
    annualDays: row.annual_days,
    paternityDays: row.paternity_days,
    probation: row.probation,
  }));
}

// Probation is its own column. Saving it must not rewrite day counts.
export async function applyLeaveBalance(
  actor: Actor,
  input: LeaveBalanceWrite,
): Promise<StoredLeaveBalance> {
  if (!canEditLeaveBalances(actor)) {
    throw new LeaveBalanceForbiddenError();
  }
  const parsed = classify(input);
  const updated =
    parsed.kind === "probation"
      ? await query<StoredRow>(
          `update leave_balances
           set probation = $2, updated_at = now()
           where employee_id = $1::bigint
           returning
             employee_id::text as employee_id,
             sick_days::text as sick_days,
             casual_days::text as casual_days,
             annual_days::text as annual_days,
             paternity_days::text as paternity_days,
             probation`,
          [parsed.employeeId, parsed.probation],
        )
      : await query<StoredRow>(
          `update leave_balances
           set sick_days = $2::numeric,
               casual_days = $3::numeric,
               annual_days = $4::numeric,
               paternity_days = $5::numeric,
               updated_at = now()
           where employee_id = $1::bigint
           returning
             employee_id::text as employee_id,
             sick_days::text as sick_days,
             casual_days::text as casual_days,
             annual_days::text as annual_days,
             paternity_days::text as paternity_days,
             probation`,
          [
            parsed.employeeId,
            parsed.sickDays,
            parsed.casualDays,
            parsed.annualDays,
            parsed.paternityDays,
          ],
        );
  const row = updated.rows[0];
  if (updated.rowCount !== 1 || !row) {
    throw new LeaveBalanceNotFoundError();
  }
  const stored = mapStored(row);
  await insertAudit(actor.id, "write", "leave_balances", stored.employeeId, auditDetail(parsed, stored));
  return stored;
}

export async function saveLeaveBalance(
  actor: Actor,
  input: LeaveBalanceWrite,
): Promise<StoredLeaveBalance> {
  return withTransaction(() => applyLeaveBalance(actor, input));
}
