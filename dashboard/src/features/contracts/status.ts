import { MissingSessionError, type Actor } from "@/shell/actor";
import { query } from "@/shell/db";

export const CONTRACT_STATUSES = ["open", "sent", "completed", "voided"] as const;

export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const CONTRACT_STATUS_ERROR = "Status must be open, sent, completed, or voided";

export const CONTRACT_MISSING_ERROR = "Contract request was not found";

const ID_MAX = BigInt("9223372036854775807");

export function isContractStatus(value: string): value is ContractStatus {
  return (CONTRACT_STATUSES as readonly string[]).includes(value);
}

export function statusCloses(status: ContractStatus): boolean {
  return status === "completed" || status === "voided";
}

export function visibleContractError(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === CONTRACT_STATUS_ERROR || raw === CONTRACT_MISSING_ERROR) {
    return raw;
  }
  return null;
}

export class ContractStatusError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractStatusError";
  }
}

export type ContractStatusResult = {
  id: string;
  status: ContractStatus;
  closedAt: string | null;
};

type StatusRow = {
  id: string;
  status: string;
  closed_at: Date | string | null;
};

function requestId(value: string): string {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new ContractStatusError(CONTRACT_MISSING_ERROR);
  }
  if (BigInt(value) > ID_MAX) {
    throw new ContractStatusError(CONTRACT_MISSING_ERROR);
  }
  return value;
}

export function closedAtValue(value: Date | string | null): string | null {
  if (value == null) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Contract closed time is not a timestamp");
  }
  return date.toISOString();
}

export async function setContractStatus(
  actor: Actor,
  requestIdValue: string,
  nextStatus: string,
): Promise<ContractStatusResult> {
  if (!actor.id) {
    throw new MissingSessionError();
  }
  const id = requestId(requestIdValue);
  if (!isContractStatus(nextStatus)) {
    throw new ContractStatusError(CONTRACT_STATUS_ERROR);
  }

  const result = await query<StatusRow>(
    `update contract_requests
     set status = $2,
         closed_at = case when $3::boolean then now() else null end,
         updated_at = now()
     where id = $1::bigint
     returning id::text as id, status, closed_at`,
    [id, nextStatus, statusCloses(nextStatus)],
  );
  const row = result.rows[0];
  if (result.rowCount !== 1 || !row || !isContractStatus(row.status)) {
    throw new ContractStatusError(CONTRACT_MISSING_ERROR);
  }
  return {
    id: row.id,
    status: row.status,
    closedAt: closedAtValue(row.closed_at),
  };
}
