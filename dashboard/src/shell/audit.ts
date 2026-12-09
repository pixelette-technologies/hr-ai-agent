import { query } from "./db";

const ACTIONS = ["view", "decrypt", "export", "write"] as const;

export type AuditAction = (typeof ACTIONS)[number];

const SENSITIVE_DETAIL =
  /\b(salary|national\s*id|cnic|iban|bank\s+detail|account\s+number)\b/i;

function assertAscii(value: string, label: string): void {
  if (!/^[\x00-\x7F]*$/.test(value)) {
    throw new Error(`${label} must be ASCII`);
  }
}

export async function insertAudit(
  actor: string,
  action: AuditAction,
  entityType: string,
  entityId: string,
  detail: string,
): Promise<void> {
  if (!actor) {
    throw new Error("Audit actor is required");
  }
  if (!ACTIONS.includes(action)) {
    throw new Error("Audit action is not allowed");
  }
  if (!entityType) {
    throw new Error("Audit entity type is required");
  }
  assertAscii(actor, "Audit actor");
  assertAscii(entityType, "Audit entity type");
  assertAscii(entityId, "Audit entity id");
  assertAscii(detail, "Audit detail");
  if (SENSITIVE_DETAIL.test(detail)) {
    throw new Error("Audit detail cannot include a national ID, bank detail, or salary");
  }
  await query(
    `insert into audit_log (actor, action, entity_type, entity_id, detail)
     values ($1, $2, $3, $4, $5)`,
    [actor, action, entityType, entityId, detail],
  );
}
