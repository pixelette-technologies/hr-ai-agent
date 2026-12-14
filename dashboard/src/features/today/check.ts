import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import {
  ATTENDANCE_STATUSES,
  todayInKarachi,
  type AttendanceStatus,
} from "@/features/attendance/rules";
import type { AttendanceRegister, AttendanceRegisterRow } from "@/features/attendance/query";
import type { LeaveRequest, LeaveStatus } from "@/features/leave/requests";
import { buildToday, isKarachiAfter2200, type TodaySnapshot } from "./model";
import { TodaySignedOut, TodayView } from "./view";

const BEFORE = new Date("2026-12-11T16:59:00Z");
const AT_CLOSE = new Date("2026-12-11T17:00:00Z");
const AFTER = new Date("2026-12-11T17:30:00Z");
const MORNING = new Date("2026-12-11T08:00:00Z");
const MIDNIGHT = new Date("2026-12-11T19:00:00Z");
const CHECK_IN = "2026-12-11T08:00:00.000Z";
const CHECK_OUT = "2026-12-11T16:00:00.000Z";

const EXCLUDED_STATUSES = [
  "Late",
  "Early Departure",
  "Absent / LWOP",
  "Unauthorized Absence",
] as const;

const PASSWORD_ASSERTIONS = `
  assert((await authenticateSigner("hr@pixelette.tech", "not-the-password")) === null, "bad password");
  assert(
    (await authenticateSigner("hr@pixelette.tech", hrPassword))?.email === "hr@pixelette.tech",
    "hr password",
  );

  const temporary = \`\${hrPassword}x\`;
  const changed = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: hrRecovery,
    password: temporary,
    confirm: temporary,
  });
  assert(changed.ok, "password reset");
  assert((await authenticateSigner("hr@pixelette.tech", hrPassword)) === null, "old password still worked");
  assert(
    (await authenticateSigner("hr@pixelette.tech", temporary))?.email === "hr@pixelette.tech",
    "new password",
  );
  const restored = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: hrRecovery,
    password: hrPassword,
    confirm: hrPassword,
  });
  assert(restored.ok, "password restore");

  const rejected = await resetSignerPassword({
    email: "hr@pixelette.tech",
    recoveryCode: "not-the-recovery-code",
    password: temporary,
    confirm: temporary,
  });
  assert(!rejected.ok && rejected.reason === "rejected", "bad recovery code");
`;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function normalize(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

function row(partial: {
  id: string;
  employeeId: string;
  employeeName: string;
  status: AttendanceStatus;
  checkIn?: string | null;
  checkOut?: string | null;
}): AttendanceRegisterRow {
  return {
    id: partial.id,
    employeeId: partial.employeeId,
    employeeName: partial.employeeName,
    checkIn: partial.checkIn === undefined ? null : partial.checkIn,
    checkOut: partial.checkOut === undefined ? null : partial.checkOut,
    netHours: null,
    source: "SLACK",
    note: null,
    status: partial.status,
    breaks: [],
  };
}

function request(partial: {
  id: string;
  employeeId: string;
  employeeName: string;
  status: LeaveStatus;
  managerId: string | null;
}): LeaveRequest {
  return {
    id: partial.id,
    employeeId: partial.employeeId,
    employeeName: partial.employeeName,
    leaveType: "sick",
    startsOn: "2026-12-15",
    endsOn: "2026-12-16",
    status: partial.status,
    managerId: partial.managerId,
    managerName: partial.managerId ? "Manager Person" : null,
    managerNote: null,
    hrNote: null,
  };
}

function register(options: {
  rows?: AttendanceRegisterRow[];
  recorded?: number;
  headcount?: number;
  counts?: Partial<Record<AttendanceStatus, number>>;
}): AttendanceRegister {
  const counts = {} as Record<AttendanceStatus, number>;
  for (const status of ATTENDANCE_STATUSES) {
    counts[status] = options.counts?.[status] ?? 0;
  }
  return {
    workDate: "2026-12-11",
    rows: options.rows ?? [],
    summary: { recorded: options.recorded ?? 0, counts },
    activeHeadcount: options.headcount ?? 0,
  };
}

function markup(snapshot: TodaySnapshot): string {
  return renderToStaticMarkup(createElement(TodayView, { snapshot }));
}

function countValue(html: string, key: string): number {
  const match = new RegExp(`data-today="${key}"[\\s\\S]*?<b>(\\d+)</b>`).exec(html);
  assert(match?.[1], `missing count ${key}`);
  return Number(match[1]);
}

function lineValue(html: string, key: string, label: string): number {
  const match = new RegExp(`data-today="${key}">${label} (\\d+)`).exec(html);
  assert(match?.[1], `missing ${label}`);
  return Number(match[1]);
}

function reasons(snapshot: TodaySnapshot): string[] {
  return snapshot.items.map((item) => item.reason);
}

function assertAbsent(snapshot: TodaySnapshot, html: string, name: string): void {
  assert(!snapshot.items.some((item) => item.name === name), `${name} was listed`);
  assert(!html.includes(name), `${name} was rendered`);
}

function assertClock(): void {
  assert(isKarachiAfter2200(BEFORE) === false, "21:59 was treated as after 22:00");
  assert(isKarachiAfter2200(AT_CLOSE) === true, "22:00 was not included");
  assert(isKarachiAfter2200(AFTER) === true, "22:30 was not after 22:00");
  assert(isKarachiAfter2200(MORNING) === false, "13:00 was treated as after 22:00");
  assert(isKarachiAfter2200(MIDNIGHT) === false, "midnight was treated as after 22:00");
  assert(todayInKarachi(AFTER) === "2026-12-11", "today date helper drifted at 22:30");
  assert(todayInKarachi(MIDNIGHT) === "2026-12-12", "today date helper drifted at midnight");
}

function assertCounts(): void {
  const filled = buildToday({
    register: register({
      recorded: 55,
      headcount: 3,
      counts: {
        Present: 1,
        Late: 2,
        "Early Departure": 3,
        "Approved Leave": 4,
        "Sick Leave (Verified)": 5,
        "Sick Leave (Pending Medical Certificate)": 6,
        "Casual Leave": 7,
        "Absent / LWOP": 8,
        "Unauthorized Absence": 9,
        "Pending HR Review": 10,
      },
    }),
    requests: [],
    now: AFTER,
  });
  assert(filled.present === 1, "Present did not come from the summary");
  assert(filled.late === 2, "Late did not come from the summary");
  assert(filled.onLeave === 22, "On leave is not the four leave statuses");
  assert(filled.needsYou === 0, "summary counts invented a needs-you row");
  assert(filled.recorded === 55, "recorded rows were recomputed");
  assert(filled.activeHeadcount === 3, "headcount was recomputed");
  const filledHtml = markup(filled);
  assert(countValue(filledHtml, "present") === 1, "Present count was not rendered");
  assert(countValue(filledHtml, "late") === 2, "Late count was not rendered");
  assert(countValue(filledHtml, "on-leave") === 22, "On leave count was not rendered");
  assert(countValue(filledHtml, "needs-you") === 0, "Needs you count was not rendered");
  assert(lineValue(filledHtml, "recorded", "Recorded rows:") === 55, "recorded line");
  assert(lineValue(filledHtml, "headcount", "Active headcount:") === 3, "headcount line");
  assert(filledHtml.indexOf('data-today="on-leave"') < filledHtml.indexOf('data-today="recorded"'), "recorded rows are not under the counts");
  assert(filledHtml.indexOf('data-today="recorded"') < filledHtml.indexOf('id="needs-you"'), "needs-you list is not under the counts");
  assert(filledHtml.includes("No rows need a person."), "empty needs-you copy");
  assert(!filledHtml.includes("Ghost Person"), "empty day invented a person");
  assert(!filledHtml.includes("/directory/"), "empty day invented a directory link");
  assert(!filledHtml.includes("<table"), "today rendered a table");
  assert(!filledHtml.includes("<form"), "today rendered a form");
  assert(!filledHtml.includes("<h1"), "today rendered a second header");

  const empty = buildToday({
    register: register({ recorded: 0, headcount: 4 }),
    requests: [],
    now: MORNING,
  });
  assert(empty.present === 0 && empty.late === 0 && empty.onLeave === 0, "missing summary was not zero");
  assert(empty.needsYou === 0, "missing summary invented needs you");
  const emptyHtml = markup(empty);
  assert(emptyHtml.includes("Recorded rows: 0"), "zero recorded rows");
  assert(emptyHtml.includes("Active headcount: 4"), "headcount without rows");
  assert(!emptyHtml.includes("Ghost Person"), "zero day invented a person");
}

function assertIncludedAttendance(): void {
  const review = row({
    id: "a1",
    employeeId: "1",
    employeeName: "Review Person",
    status: "Pending HR Review",
    checkIn: CHECK_IN,
    checkOut: CHECK_OUT,
  });
  const certificate = row({
    id: "a2",
    employeeId: "2",
    employeeName: "Certificate Person",
    status: "Sick Leave (Pending Medical Certificate)",
    checkIn: CHECK_IN,
    checkOut: CHECK_OUT,
  });
  const snapshot = buildToday({
    register: register({
      rows: [review, certificate],
      counts: {
        "Pending HR Review": 9,
        "Sick Leave (Pending Medical Certificate)": 4,
      },
    }),
    requests: [],
    now: MORNING,
  });
  assert(snapshot.needsYou === 2, "included attendance rows were dropped or doubled");
  assert(snapshot.onLeave === 4, "pending certificate was left out of on leave");
  assert(reasons(snapshot).includes("Pending HR Review"), "Pending HR Review was not a need");
  assert(
    reasons(snapshot).includes("Sick Leave (Pending Medical Certificate)"),
    "pending certificate was not a need",
  );
  const html = markup(snapshot);
  assert(html.includes('href="/directory/1"'), "review row did not link to the person");
  assert(html.includes('href="/directory/2"'), "certificate row did not link to the person");
  assert(html.includes("Review Person"), "review row name missing");
  assert(html.includes("Certificate Person"), "certificate row name missing");
  assert(html.includes("var(--brand)"), "status chip did not use the brand fill");
}

function assertIncludedLeave(): void {
  const hrLeave = request({
    id: "l1",
    employeeId: "31",
    employeeName: "Hr Leave Person",
    status: "pending_hr",
    managerId: "4",
  });
  const nullManager = request({
    id: "l2",
    employeeId: "32",
    employeeName: "Null Manager Person",
    status: "pending_manager",
    managerId: null,
  });
  const snapshot = buildToday({
    register: register({}),
    requests: [hrLeave, nullManager],
    now: MORNING,
  });
  assert(reasons(snapshot).includes("pending_hr"), "pending_hr was not a need");
  assert(reasons(snapshot).includes("pending_manager"), "null manager pending_manager was not a need");
  assert(snapshot.items.every((item) => item.href === "/leave"), "a leave row left /leave");
  assert(!snapshot.items.some((item) => item.href.includes("/directory/")), "leave invented an attendance row");
  const html = markup(snapshot);
  assert(html.includes('href="/leave"'), "leave row did not link to /leave");
  assert(html.includes("Hr Leave Person"), "pending_hr name missing");
  assert(html.includes("Null Manager Person"), "null manager name missing");
  assert(!html.includes('href="/directory/31"'), "pending_hr invented a directory row");
  assert(!html.includes('href="/directory/32"'), "null manager invented a directory row");
}

function assertNoCheckout(): void {
  const open = row({
    id: "o1",
    employeeId: "3",
    employeeName: "Open Person",
    status: "Present",
    checkIn: CHECK_IN,
    checkOut: null,
  });
  const openLate = row({
    id: "o2",
    employeeId: "4",
    employeeName: "Open Late Person",
    status: "Late",
    checkIn: CHECK_IN,
    checkOut: null,
  });
  const noCheckIn = row({
    id: "o3",
    employeeId: "5",
    employeeName: "No Checkin Person",
    status: "Present",
    checkIn: null,
    checkOut: null,
  });
  const closed = row({
    id: "o4",
    employeeId: "6",
    employeeName: "Closed Person",
    status: "Present",
    checkIn: CHECK_IN,
    checkOut: CHECK_OUT,
  });
  const rows = [open, openLate, noCheckIn, closed];

  const before = buildToday({
    register: register({ rows, counts: { Present: 2, Late: 1 } }),
    requests: [],
    now: BEFORE,
  });
  assert(before.items.length === 0, "no checkout was listed before 22:00");
  assertAbsent(before, markup(before), "Open Person");
  assertAbsent(before, markup(before), "Open Late Person");

  const after = buildToday({
    register: register({ rows, counts: { Present: 2, Late: 1 } }),
    requests: [],
    now: AFTER,
  });
  assert(open.status === "Present", "no checkout wrote a status");
  assert(openLate.status === "Late", "no checkout wrote Late");
  assert(after.items.length === 2, "no checkout rows were dropped or doubled");
  assert(after.items.every((item) => item.reason === "no checkout"), "no checkout used another label");
  assert(!reasons(after).includes("Late"), "Late was listed as a task");
  assert(!reasons(after).includes("Present"), "Present was listed as a task");
  const afterHtml = markup(after);
  assert(afterHtml.includes('href="/directory/3"'), "open row did not link to the person");
  assert(afterHtml.includes('href="/directory/4"'), "open late row did not link to the person");
  assert(afterHtml.includes("no checkout"), "no checkout label missing");
  assert(!afterHtml.includes('data-reason="Late"'), "Late was rendered as the task");
  assertAbsent(after, afterHtml, "No Checkin Person");
  assertAbsent(after, afterHtml, "Closed Person");

  const atClose = buildToday({
    register: register({ rows: [open] }),
    requests: [],
    now: AT_CLOSE,
  });
  assert(atClose.items.length === 1 && atClose.items[0]?.reason === "no checkout", "22:00 skipped no checkout");
}

function assertExcludedStatuses(): void {
  const rows = EXCLUDED_STATUSES.map((status, index) =>
    row({
      id: `x${index}`,
      employeeId: String(70 + index),
      employeeName: `${status} Person`,
      status,
      checkIn: CHECK_IN,
      checkOut: CHECK_OUT,
    }),
  );
  const snapshot = buildToday({
    register: register({
      rows,
      counts: { Late: 2, "Early Departure": 1, "Absent / LWOP": 1, "Unauthorized Absence": 1 },
    }),
    requests: [],
    now: AFTER,
  });
  const html = markup(snapshot);
  assert(snapshot.items.length === 0, "an excluded status was listed");
  for (const status of EXCLUDED_STATUSES) {
    assert(!reasons(snapshot).includes(status), `${status} was listed as a task`);
    assert(!html.includes(`data-reason="${status}"`), `${status} was rendered as a task`);
    assertAbsent(snapshot, html, `${status} Person`);
  }
  assert(snapshot.late === 2, "excluding Late cleared the Late count");
}

function assertExcludedLeave(): void {
  const named = [
    request({
      id: "e1",
      employeeId: "81",
      employeeName: "Has Manager Person",
      status: "pending_manager",
      managerId: "9",
    }),
    request({
      id: "e2",
      employeeId: "82",
      employeeName: "Approved Leave Person",
      status: "approved",
      managerId: null,
    }),
    request({
      id: "e3",
      employeeId: "83",
      employeeName: "Rejected Leave Person",
      status: "rejected",
      managerId: null,
    }),
    request({
      id: "e4",
      employeeId: "84",
      employeeName: "Cancelled Leave Person",
      status: "cancelled",
      managerId: null,
    }),
  ];
  const snapshot = buildToday({
    register: register({}),
    requests: named,
    now: AFTER,
  });
  const html = markup(snapshot);
  assert(snapshot.items.length === 0, "an excluded leave request was listed");
  for (const leave of named) {
    assertAbsent(snapshot, html, leave.employeeName);
  }
}

function assertPresentWithOpenLeave(): void {
  const present = row({
    id: "p1",
    employeeId: "8",
    employeeName: "Present Person",
    status: "Present",
    checkIn: CHECK_IN,
    checkOut: CHECK_OUT,
  });
  const leave = request({
    id: "p2",
    employeeId: "8",
    employeeName: "Present Person",
    status: "pending_hr",
    managerId: "4",
  });
  const snapshot = buildToday({
    register: register({ rows: [present], counts: { Present: 1 } }),
    requests: [leave],
    now: MORNING,
  });
  assert(snapshot.present === 1, "an open leave changed Present");
  assert(snapshot.items.length === 1, "present person with open leave was not a single need");
  assert(snapshot.items[0]?.kind === "leave", "present row became the need");
  assert(snapshot.items[0]?.href === "/leave", "open leave did not link to /leave");
  assert(snapshot.items[0]?.reason === "pending_hr", "open leave reason changed");
  const html = markup(snapshot);
  assert(html.includes("Present Person"), "present person with open leave was hidden");
  assert(!html.includes('href="/directory/8"'), "present row was listed as attendance work");
}

function assertOneAttendanceLine(): void {
  const review = row({
    id: "d1",
    employeeId: "11",
    employeeName: "Both Signals Person",
    status: "Pending HR Review",
    checkIn: CHECK_IN,
    checkOut: null,
  });
  const snapshot = buildToday({
    register: register({ rows: [review], counts: { "Pending HR Review": 1 } }),
    requests: [],
    now: AFTER,
  });
  assert(snapshot.items.length === 1, "one attendance row became two needs");
  assert(snapshot.items[0]?.reason === "Pending HR Review", "status need was replaced");
  assert(review.status === "Pending HR Review", "combining signals wrote a status");
}

function assertLeaveOnlyPerson(): void {
  const leave = request({
    id: "only",
    employeeId: "99",
    employeeName: "Leave Only Person",
    status: "pending_hr",
    managerId: null,
  });
  const snapshot = buildToday({
    register: register({ recorded: 0, headcount: 2 }),
    requests: [leave],
    now: MORNING,
  });
  assert(snapshot.items.length === 1, "leave-only person was dropped");
  assert(snapshot.recorded === 0, "leave-only person became a recorded row");
  const html = markup(snapshot);
  assert(html.includes("Leave Only Person"), "leave-only name missing");
  assert(html.includes('href="/leave"'), "leave-only row missed /leave");
  assert(!html.includes('href="/directory/99"'), "leave-only person was invented on attendance");
  assert(!html.includes("Ghost Person"), "headcount invented a second person");
}

function assertSources(): void {
  const folder = new URL(".", import.meta.url);
  for (const name of readdirSync(folder)) {
    if (name === "check.ts" || !/\.(ts|tsx)$/.test(name)) {
      continue;
    }
    const source = readFileSync(new URL(name, folder), "utf8");
    assert(!/\bdelete\s+from\b/i.test(source), `${name} deletes rows`);
    assert(!/\binsert\s+into\b/i.test(source), `${name} inserts rows`);
    assert(!/\bupdate\s+/i.test(source), `${name} updates rows`);
    assert(!source.includes("correctAttendance"), `${name} writes attendance`);
    assert(!source.includes("fileLeaveRequest"), `${name} files leave`);
    assert(!source.includes("moveLeaveRequest"), `${name} moves leave`);
    assert(!source.includes("@/shell/db"), `${name} queries on its own`);
    assert(!/#[0-9a-f]{3,8}\b/i.test(source), `${name} adds a status color`);
    assert(!/\brgb\(/i.test(source), `${name} adds a status color`);
  }

  const screen = readFileSync(new URL("./screen.tsx", import.meta.url), "utf8");
  assert(screen.includes('import { readAttendanceRegister } from "@/features/attendance/query"'), "screen misses readAttendanceRegister");
  assert(screen.includes('import { listLeaveRequests } from "@/features/leave/requests"'), "screen misses listLeaveRequests");
  assert(screen.includes('import { todayInKarachi } from "@/features/attendance/rules"'), "screen misses the date helper");
  assert(screen.includes("const now = new Date()"), "screen does not keep one clock");
  assert(screen.includes("readAttendanceRegister(todayInKarachi(now))"), "today is not the Karachi date");
  assert(screen.includes("listLeaveRequests()"), "screen does not list leave requests");
  assert(screen.includes("buildToday({ register, requests, now })"), "screen does not build today from those reads");
  assert(!screen.includes("readAttendanceRegister(") || screen.split("readAttendanceRegister(").length === 2, "screen reads the register twice");

  const page = readFileSync(new URL("../../app/page.tsx", import.meta.url), "utf8");
  assert(page.includes('from "@/features/today/screen"'), "home does not render today");
  assert(!page.includes("No features are linked."), "home still has the empty nav copy");
  assert(!page.includes("Change directory"), "home still dumps permissions");
  assert(!page.includes("feature-nav"), "home still has the feature nav");
  assert(!page.includes("readWorkingEmployees"), "home still lists the roster");

  const signedOut = renderToStaticMarkup(createElement(TodaySignedOut));
  assert(signedOut.includes("<h2>Today</h2>"), "signed-out title");
  assert(signedOut.includes("Sign in to read today."), "signed-out copy");
  assert(!signedOut.includes("Needs you"), "signed-out shows needs you");
  assert(!signedOut.includes("No features are linked."), "signed-out empty nav");
  assert(!signedOut.includes("feature-nav"), "signed-out feature nav");
  assert(!signedOut.includes("Change directory"), "signed-out permission dump");

  const signIn = normalize(readFileSync(new URL("../../../scripts/sign-in-check.ts", import.meta.url), "utf8"));
  assert(signIn.includes(normalize(PASSWORD_ASSERTIONS).trim()), "password assertions were edited");
  assert(signIn.includes('assert(hr.includes("Today")'), "home check missed Today");
  assert(signIn.includes('assert(hr.includes("Needs you")'), "home check missed Needs you");
  assert(signIn.includes('assert(hr.includes("Present")'), "home check missed Present");
  assert(signIn.includes('assert(hr.includes("Late")'), "home check missed Late");
  assert(signIn.includes('assert(hr.includes("On leave")'), "home check missed On leave");
  assert(signIn.includes('assert(hr.includes("Recorded rows:")'), "home check missed recorded rows");
  assert(signIn.includes('assert(hr.includes("Active headcount:")'), "home check missed headcount");
  assert(signIn.includes('assert(!hr.includes("No features are linked.")'), "home check still requires the empty nav");
  assert(!signIn.includes('assert(hr.includes("No features are linked.")'), "home check still requires the empty nav");
  assert(!signIn.includes('assert(hr.includes("Change directory: yes")'), "home check still requires the permission dump");
  assert(!signIn.includes('id="feature-nav"></nav>'), "home check still requires an empty feature nav");
  assert(!signIn.includes("Sign in to read the directory."), "home check still requires the old signed-out copy");
  assert(signIn.includes('assert(stranger.includes("Sign in to read today.")'), "home check missed the signed-out copy");
  assert(signIn.includes('assert(!stranger.includes("Needs you")'), "home check still shows needs you when signed out");
}

function main(): void {
  assertClock();
  assertCounts();
  assertIncludedAttendance();
  assertIncludedLeave();
  assertNoCheckout();
  assertExcludedStatuses();
  assertExcludedLeave();
  assertPresentWithOpenLeave();
  assertOneAttendanceLine();
  assertLeaveOnlyPerson();
  assertSources();
  console.log("today checks passed");
}

main();
