import { isStandingMeeting, resolveDisplayName, type NamedEmployee } from "./match";
import { encryptPlainToken, zoomSignatureIsValid } from "./verify";

const MAX_SKEW_MS = 5 * 60 * 1000;

export type ZoomEventRow = {
  meetingId: "88681417651";
  eventKind: "joined" | "left";
  displayName: string;
  occurredAt: string;
  slackUserId: string | null;
  matchLabel: "matched" | "not_in_directory";
  zoomRequestId: string;
};

export type ZoomResponse = {
  status: number;
  body: Record<string, string | boolean>;
};

type ZoomBody = {
  event?: unknown;
  event_ts?: unknown;
  payload?: {
    plainToken?: unknown;
    object?: {
      id?: unknown;
      participant?: {
        user_name?: unknown;
        join_time?: unknown;
        leave_time?: unknown;
      };
    };
  };
};

function eventKind(eventName: unknown): "joined" | "left" | "" {
  if (eventName === "meeting.participant_joined") {
    return "joined";
  }
  if (eventName === "meeting.participant_left") {
    return "left";
  }
  return "";
}

function occurredAt(participant: { join_time?: unknown; leave_time?: unknown }, eventTs: unknown): string {
  const fromParticipant = participant.join_time || participant.leave_time;
  if (typeof fromParticipant === "string" && !Number.isNaN(Date.parse(fromParticipant))) {
    return new Date(fromParticipant).toISOString();
  }
  const millis = Number(eventTs);
  if (Number.isFinite(millis) && millis > 0) {
    return new Date(millis).toISOString();
  }
  return "";
}

function timestampIsFresh(timestamp: string | null, nowMs: number): boolean {
  if (!timestamp || !/^\d+$/.test(timestamp)) {
    return false;
  }
  const sentMs = Number(timestamp) * 1000;
  return Math.abs(nowMs - sentMs) <= MAX_SKEW_MS;
}

export async function handleZoomPost(input: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  requestId: string | null;
  secret: string;
  nowMs?: number;
  loadEmployees: () => Promise<readonly NamedEmployee[]>;
  insertEvent: (row: ZoomEventRow) => Promise<void>;
}): Promise<ZoomResponse> {
  if (!input.secret) {
    return { status: 500, body: { error: "zoom_not_configured" } };
  }

  let body: ZoomBody;
  try {
    body = JSON.parse(input.rawBody) as ZoomBody;
  } catch {
    return { status: 400, body: { error: "invalid_json" } };
  }

  if (!zoomSignatureIsValid(input.rawBody, input.timestamp, input.signature, input.secret)) {
    return { status: 401, body: { error: "invalid_signature" } };
  }
  if (!timestampIsFresh(input.timestamp, input.nowMs ?? Date.now())) {
    return { status: 401, body: { error: "stale_timestamp" } };
  }

  if (body.event === "endpoint.url_validation") {
    const plainToken = body.payload?.plainToken;
    if (typeof plainToken !== "string" || plainToken.length === 0) {
      return { status: 400, body: { error: "missing_plain_token" } };
    }
    return {
      status: 200,
      body: {
        plainToken,
        encryptedToken: encryptPlainToken(plainToken, input.secret),
      },
    };
  }

  const kind = eventKind(body.event);
  if (!kind) {
    return { status: 200, body: { dropped: "event" } };
  }
  if (!isStandingMeeting(body.payload?.object?.id)) {
    return { status: 200, body: { dropped: "meeting" } };
  }
  if (!input.requestId) {
    return { status: 400, body: { error: "missing_request_id" } };
  }

  const participant = body.payload?.object?.participant ?? {};
  const when = occurredAt(participant, body.event_ts);
  if (!when) {
    return { status: 400, body: { error: "missing_time" } };
  }

  const displayName = String(participant.user_name ?? "").trim();
  const resolved = resolveDisplayName(displayName, await input.loadEmployees());
  await input.insertEvent({
    meetingId: "88681417651",
    eventKind: kind,
    displayName,
    occurredAt: when,
    slackUserId: resolved.slackUserId,
    matchLabel: resolved.matchLabel,
    zoomRequestId: input.requestId,
  });
  return { status: 200, body: { stored: true, matchLabel: resolved.matchLabel } };
}
