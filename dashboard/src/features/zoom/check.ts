import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { endPool, query, withTransaction } from "@/shell/db";
import { handleZoomPost } from "./handle";
import { resolveDisplayName } from "./match";
import { encryptPlainToken, signZoomBody } from "./verify";
import { insertZoomEvent, loadActiveEmployees } from "./store";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function loadEnvFile(): void {
  const envPath = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  const text = readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eq = line.indexOf("=");
    if (eq === -1) {
      continue;
    }
    const key = line.slice(0, eq);
    if (process.env[key] === undefined) {
      process.env[key] = line.slice(eq + 1);
    }
  }
}

function scanSources(): void {
  const folder = new URL(".", import.meta.url);
  for (const name of readdirSync(folder)) {
    if (name === "check.ts" || !name.endsWith(".ts")) {
      continue;
    }
    const source = readFileSync(new URL(name, folder), "utf8");
    assert(!source.includes("attendance_records"), `${name} mentions attendance`);
    assert(!/\bdelete\s+from\b/i.test(source), `${name} deletes rows`);
  }
  const route = readFileSync(new URL("../../app/api/zoom/route.ts", import.meta.url), "utf8");
  assert(route.includes("handleZoomPost"), "route does not handle the Zoom post");
  assert(!route.includes("@/auth"), "route requires a dashboard session");
  assert(!route.includes("attendance_records"), "route mentions attendance");
}

function names(): void {
  const employees = [
    { fullName: "Syed Bilal Rashid", slackUserId: "U09CK74P961" },
    { fullName: "Ammar Hanif", slackUserId: "U02RCD68GPJ" },
  ];
  for (const name of ["Bilal", "Bilal Rashid", "Syed Bilal Rashid", "Rashid"]) {
    assert(resolveDisplayName(name, employees).slackUserId === "U09CK74P961", `${name} missed Bilal`);
  }
  for (const name of ["Ammar", "Ammar Hanif"]) {
    assert(resolveDisplayName(name, employees).slackUserId === "U02RCD68GPJ", `${name} missed Ammar`);
  }
  assert(resolveDisplayName("Guest", employees).matchLabel === "not_in_directory", "guest was matched");
  const two = [...employees, { fullName: "Bilal Khan", slackUserId: "U111" }];
  assert(resolveDisplayName("Bilal", two).matchLabel === "not_in_directory", "two Bilals were matched");
}

function signed(rawBody: string, timestamp: string, secret: string) {
  return signZoomBody(rawBody, timestamp, secret);
}

async function logic(): Promise<void> {
  const secret = "test-secret";
  const nowMs = 1_700_000_000_000;
  const timestamp = "1700000000";
  const validationBody = JSON.stringify({
    event: "endpoint.url_validation",
    payload: { plainToken: "abc" },
  });
  const unsigned = await handleZoomPost({
    rawBody: validationBody,
    timestamp,
    signature: null,
    requestId: null,
    secret,
    nowMs,
    loadEmployees: async () => {
      throw new Error("unsigned validation read the directory");
    },
    insertEvent: async () => {
      throw new Error("unsigned validation stored an event");
    },
  });
  assert(unsigned.status === 401, "unsigned validation was accepted");
  assert(unsigned.body.encryptedToken === undefined, "unsigned validation returned a hash");

  const validation = await handleZoomPost({
    rawBody: validationBody,
    timestamp,
    signature: signed(validationBody, timestamp, secret),
    requestId: null,
    secret,
    nowMs,
    loadEmployees: async () => {
      throw new Error("validation read the directory");
    },
    insertEvent: async () => {
      throw new Error("validation stored an event");
    },
  });
  assert(validation.status === 200, "validation status");
  assert(validation.body.plainToken === "abc", "validation token");
  assert(validation.body.encryptedToken === encryptPlainToken("abc", secret), "validation hash");

  const raw = JSON.stringify({
    event: "meeting.participant_joined",
    event_ts: 1_700_000_000_000,
    payload: { object: { id: "886 8141 7651", participant: { user_name: "Guest", join_time: "2026-12-09T12:00:00Z" } } },
  });
  let inserted = 0;
  const stored = await handleZoomPost({
    rawBody: raw,
    timestamp,
    signature: signed(raw, timestamp, secret),
    requestId: "req-logic",
    secret,
    nowMs,
    loadEmployees: async () => [{ fullName: "Ammar Hanif", slackUserId: "U02RCD68GPJ" }],
    insertEvent: async (row) => {
      inserted += 1;
      assert(row.matchLabel === "not_in_directory", "guest was labeled matched");
      assert(row.meetingId === "88681417651", "meeting id was not normalized");
      assert(row.eventKind === "joined", "kind");
    },
  });
  assert(stored.status === 200 && stored.body.stored === true, "standing meeting was not stored");
  assert(inserted === 1, "insert count");

  const staleTimestamp = String(Number(timestamp) - 10 * 60);
  let staleInserted = 0;
  const stale = await handleZoomPost({
    rawBody: raw,
    timestamp: staleTimestamp,
    signature: signed(raw, staleTimestamp, secret),
    requestId: "req-stale",
    secret,
    nowMs,
    loadEmployees: async () => [],
    insertEvent: async () => {
      staleInserted += 1;
    },
  });
  assert(stale.status === 401 && stale.body.error === "stale_timestamp", "stale event was accepted");
  assert(staleInserted === 0, "stale event was stored");

  const rejected = await handleZoomPost({
    rawBody: raw,
    timestamp,
    signature: "v0=nope",
    requestId: "req-bad",
    secret,
    nowMs,
    loadEmployees: async () => [],
    insertEvent: async () => {
      throw new Error("bad signature stored an event");
    },
  });
  assert(rejected.status === 401, "bad signature was accepted");

  const other = await handleZoomPost({
    rawBody: raw.replace("886 8141 7651", "111"),
    timestamp,
    signature: signed(raw.replace("886 8141 7651", "111"), timestamp, secret),
    requestId: "req-other",
    secret,
    nowMs,
    loadEmployees: async () => {
      throw new Error("other meeting read the directory");
    },
    insertEvent: async () => {
      throw new Error("other meeting stored an event");
    },
  });
  assert(other.status === 200 && other.body.dropped === "meeting", "other meeting was not dropped");
}

async function counts(): Promise<{ attendance: number; events: number }> {
  const result = await query<{ attendance: number; events: number }>(
    `select
       (select count(*) from attendance_records)::int as attendance,
       (select count(*) from zoom_participant_events)::int as events`,
  );
  return result.rows[0];
}

async function databaseProbe(): Promise<void> {
  const before = await counts();
  let rolledBack = false;
  try {
    await withTransaction(async () => {
      const raw = JSON.stringify({
        event: "meeting.participant_left",
        payload: {
          object: {
            id: "88681417651",
            participant: { user_name: "Zoom Check Guest", leave_time: "2026-12-09T17:00:00Z" },
          },
        },
      });
      const secret = "probe-secret";
      const requestId = "zoom-check-probe";
      const nowMs = Date.now();
      const timestamp = String(Math.floor(nowMs / 1000));
      const result = await handleZoomPost({
        rawBody: raw,
        timestamp,
        signature: signZoomBody(raw, timestamp, secret),
        requestId,
        secret,
        nowMs,
        loadEmployees: loadActiveEmployees,
        insertEvent: insertZoomEvent,
      });
      assert(result.body.matchLabel === "not_in_directory", "probe name matched a directory row");
      const stored = await query<{ zoom_request_id: string }>(
        "select zoom_request_id from zoom_participant_events where zoom_request_id = $1",
        [requestId],
      );
      assert(stored.rows.length === 1, "probe row was not inserted");
      const during = await counts();
      assert(during.attendance === before.attendance, "probe changed attendance");
      throw new Error("rollback-check");
    });
  } catch (error) {
    rolledBack = error instanceof Error && error.message === "rollback-check";
    if (!rolledBack) {
      throw error;
    }
  }
  assert(rolledBack, "probe committed");
  const after = await counts();
  assert(after.attendance === before.attendance, "attendance changed after rollback");
  assert(after.events === before.events, "event row was committed");
}

async function main(): Promise<void> {
  scanSources();
  names();
  await logic();
  loadEnvFile();
  await databaseProbe();
  console.log("zoom checks passed");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await endPool();
  });
