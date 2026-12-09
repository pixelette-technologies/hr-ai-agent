import { query } from "@/shell/db";
import type { NamedEmployee } from "./match";
import type { ZoomEventRow } from "./handle";

export async function loadActiveEmployees(): Promise<NamedEmployee[]> {
  const result = await query<{ full_name: string; slack_user_id: string }>(
    `select full_name, slack_user_id
     from employees
     where deleted_at is null
       and status = 'active'
       and slack_user_id is not null`,
  );
  return result.rows.map((row) => ({
    fullName: row.full_name,
    slackUserId: row.slack_user_id,
  }));
}

export async function insertZoomEvent(row: ZoomEventRow): Promise<void> {
  await query(
    `insert into zoom_participant_events (
       meeting_id, event_kind, display_name, occurred_at,
       slack_user_id, match_label, zoom_request_id
     ) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (zoom_request_id) do nothing`,
    [
      row.meetingId,
      row.eventKind,
      row.displayName,
      row.occurredAt,
      row.slackUserId,
      row.matchLabel,
      row.zoomRequestId,
    ],
  );
}
