import { query } from "@/shell/db";

export type AuditEntry = {
  id: string;
  actor: string;
  action: string;
  entity: string;
  detail: string | null;
  createdAt: string;
};

type AuditRow = {
  id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  detail: string | null;
  created_at: Date | string;
};

function entityLabel(entityType: string, entityId: string | null): string {
  if (entityId === null || entityId === "") {
    return entityType;
  }
  return `${entityType} ${entityId}`;
}

function createdAtIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Audit time is invalid");
  }
  return date.toISOString();
}

export async function readAuditLog(): Promise<AuditEntry[]> {
  const result = await query<AuditRow>(
    `select id::text as id,
            actor,
            action,
            entity_type,
            entity_id,
            detail,
            created_at
     from audit_log
     order by created_at desc, id desc`,
  );
  return result.rows.map((row) => ({
    id: row.id,
    actor: row.actor,
    action: row.action,
    entity: entityLabel(row.entity_type, row.entity_id),
    detail: row.detail,
    createdAt: createdAtIso(row.created_at),
  }));
}
