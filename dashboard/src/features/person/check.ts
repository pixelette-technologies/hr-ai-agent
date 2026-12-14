import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { EmployeeAttendanceRow } from "../attendance/query";
import type { DirectoryPerson } from "../directory/query";
import { PersonMissing, PersonSignedOut, PersonView } from "./view";

const folder = dirname(fileURLToPath(import.meta.url));

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function unusedAction(): Promise<void> {}

function readSource(name: string): string {
  return readFileSync(join(folder, name), "utf8");
}

function assertSources(): void {
  for (const name of readdirSync(folder)) {
    if (name === "check.ts" || !/\.(ts|tsx)$/.test(name)) {
      continue;
    }
    const source = readSource(name);
    assert(!/\bdelete\s+from\b/i.test(source), `${name} deletes rows`);
    assert(!source.includes("<h1"), `${name} renders a site header`);
    assert(!source.includes("<header"), `${name} renders a site header`);
    assert(!source.includes("createEmployeeAction"), `${name} adds create on the person page`);
    assert(!/#[0-9a-fA-F]{3,8}\b/.test(source), `${name} uses a raw color`);
    assert(!/\b(?:green|red|blue)\b/i.test(source), `${name} uses a status color`);
  }

  const screen = readSource("screen.tsx");
  assert(screen.includes("readEmployeeAttendance("), "screen does not call readEmployeeAttendance");
  assert(screen.includes("readDirectoryPerson("), "screen only reads the working list");
  assert(screen.includes("onWorkingList={person.onWorkingList}"), "a stored person off the working list is hidden");
  assert(screen.includes("correctAttendanceAction"), "correction form misses the attendance action");
  assert(screen.includes("updateEmployeeAction"), "directory edit misses the update action");
  assert(screen.includes("markLeftAction"), "left misses the directory action");
  assert(screen.includes("softDeleteEmployeeAction"), "soft-delete misses the directory action");
  assert(screen.includes("correctAction={correctAttendanceAction}"), "correction form is not bound to the attendance action");
  assert(screen.includes("updateAction={updateEmployeeAction}"), "directory edit is not bound to the update action");
  assert(screen.includes("leftAction={markLeftAction}"), "left is not bound to the directory action");
  assert(
    screen.includes("softDeleteAction={softDeleteEmployeeAction}"),
    "soft-delete is not bound to the directory action",
  );

  const view = readSource("view.tsx");
  assert(view.includes("Save correction"), "view dropped Save correction");
  assert(view.includes("Slack user id"), "view dropped Slack user id");
  assert(view.includes("action={correctAction}"), "correction form has no action");
  assert(view.includes("action={updateAction}"), "directory form has no action");
  assert(view.includes("action={leftAction}"), "left form has no action");
  assert(view.includes("action={softDeleteAction}"), "soft-delete form has no action");
  assert(view.includes('name="slackUserId"'), "Slack user id is not posted");
  assert(view.includes('name="recordId"'), "correction form misses the record");
  assert(view.includes('name="reason"'), "correction form misses the reason");
  assert(!view.includes("Add employee"), "create moved onto the person page");

  const page = readFileSync(join(folder, "../../app/directory/[id]/page.tsx"), "utf8");
  assert(!/\bdelete\s+from\b/i.test(page), "person route deletes rows");
  assert(page.includes('from "@/features/person"'), "person route does not render the person screen");
  assert(!page.includes("createEmployeeAction"), "person route adds create");
}

function person(overrides: Partial<DirectoryPerson> = {}): DirectoryPerson {
  return {
    id: "7",
    fullName: "Fixture Person",
    workEmail: "fixture.person@example.com",
    slackUserId: "UFIXTUREPERSON1",
    role: "EMPLOYEE",
    managerId: null,
    managerName: null,
    startDate: "2024-04-15",
    status: "active",
    ...overrides,
  };
}

function history(): EmployeeAttendanceRow[] {
  return [
    {
      id: "41",
      employeeId: "7",
      employeeName: "Fixture Person",
      workDate: "2026-12-11",
      checkIn: "2026-12-11T07:44:00.000Z",
      checkOut: null,
      netHours: null,
      source: "SLACK",
      note: "Stored note",
      status: "Present",
      breaks: [
        {
          id: "9",
          startedAt: "2026-12-11T09:00:00.000Z",
          endedAt: "2026-12-11T09:30:00.000Z",
          note: "lunch",
        },
      ],
    },
    {
      id: "40",
      employeeId: "7",
      employeeName: "Fixture Person",
      workDate: "2026-12-10",
      checkIn: "2026-12-10T08:00:00.000Z",
      checkOut: "2026-12-10T12:00:00.000Z",
      netHours: "4.00",
      source: "ZOOM",
      note: null,
      status: "Late",
      breaks: [],
    },
  ];
}

function render(props: {
  person: DirectoryPerson;
  rows: readonly EmployeeAttendanceRow[];
  canCorrect?: boolean;
  canEdit?: boolean;
  onWorkingList?: boolean;
}): string {
  return renderToStaticMarkup(
    createElement(PersonView, {
      person: props.person,
      people: [props.person],
      rows: props.rows,
      canCorrect: props.canCorrect ?? true,
      canEdit: props.canEdit ?? true,
      onWorkingList: props.onWorkingList ?? true,
      correctAction: unusedAction,
      updateAction: unusedAction,
      leftAction: unusedAction,
      softDeleteAction: unusedAction,
    }),
  );
}

function assertFixture(): void {
  const html = render({ person: person(), rows: history() });
  assert(html.includes("Save correction"), "fixture missed Save correction");
  assert(html.includes("Slack user id"), "fixture missed Slack user id");
  assert(!/\bdelete\s+from\b/i.test(html), "fixture rendered delete from");
  assert(html.includes("Fixture Person"), "fixture missed the name");
  assert(html.includes("UFIXTUREPERSON1"), "fixture missed the Slack user id value");
  assert(html.includes('name="slackUserId"'), "fixture missed the Slack field");
  assert(html.includes('name="recordId"'), "fixture missed the record field");
  assert(html.includes('value="41"'), "fixture missed the newest record");
  assert(html.includes("Stored note"), "fixture missed the note");
  assert(html.includes("lunch"), "fixture missed the break");
  assert(html.includes("SLACK"), "fixture missed the source");
  assert(html.includes("No breaks"), "fixture missed an empty break list");
  assert(html.includes("Present"), "fixture missed the status word");
  assert(html.includes("Late"), "fixture missed the older status");
  assert(html.includes(">Source<"), "fixture missed the source column");
  assert(html.includes(">Note<"), "fixture missed the note column");
  assert(html.includes(">Breaks<"), "fixture missed the breaks column");
  assert(html.includes("Mark left"), "fixture missed left");
  assert(html.includes("Soft-delete"), "fixture missed soft-delete");
  assert(html.includes("Save person"), "fixture missed the directory save");
  assert(!html.includes("Add employee"), "fixture offered create");
  assert(!html.includes("U0BE15JE5L5"), "fixture rendered the connector Slack id");
  assert(!html.includes("<h1"), "fixture rendered a site header");
  assert(!html.includes("<header"), "fixture rendered a site header");
  const newest = html.indexOf("2026-12-11");
  const older = html.indexOf("2026-12-10");
  assert(newest !== -1 && older !== -1 && newest < older, "history was not newest first");
  assert(!html.includes("2026-12-09"), "fixture invented a date");

  const empty = render({ person: person(), rows: [] });
  assert(empty.includes("No attendance rows for this person."), "empty history had no sentence");
  assert(empty.includes("Slack user id"), "empty history dropped Slack user id");
  assert(!empty.includes("Save correction"), "empty history showed a correction form");
  assert(!empty.includes("2026-12-11"), "empty history invented a date");
  assert(!/\bdelete\s+from\b/i.test(empty), "empty history rendered delete from");

  const left = render({ person: person({ status: "left" }), rows: history() });
  assert(!left.includes("Mark left"), "a left person was offered Mark left");
  assert(left.includes("Soft-delete"), "a left person lost soft-delete");
  assert(left.includes("Save correction"), "a left person lost correction");

  const removed = render({ person: person(), rows: history(), onWorkingList: false });
  assert(removed.includes("This person is off the working list."), "a removed person was treated as missing");
  assert(removed.includes("Save correction"), "a removed person lost correction");
  assert(removed.includes("Slack user id"), "a removed person dropped Slack user id");
  assert(!removed.includes("Save person"), "a removed person offered a directory save");
  assert(!removed.includes("Soft-delete"), "a removed person offered soft-delete");
  assert(!removed.includes("This person is not on the working list."), "a removed person used the missing copy");

  const denied = render({ person: person(), rows: history(), canCorrect: false, canEdit: false });
  assert(!denied.includes("Save correction"), "a denied account could correct");
  assert(denied.includes("This account cannot correct attendance."), "denied copy missing");
  assert(denied.includes("Slack user id"), "a read-only page dropped Slack user id");
  assert(!denied.includes("Soft-delete"), "a read-only page offered soft-delete");
  assert(!denied.includes('name="slackUserId"'), "a read-only page posted Slack user id");

  const signedOut = renderToStaticMarkup(createElement(PersonSignedOut));
  assert(signedOut.includes("<h2>Person</h2>"), "signed-out title");
  assert(signedOut.includes("Sign in to read this person."), "signed-out copy");
  assert(!signedOut.includes("Save correction"), "signed-out showed a correction form");
  assert(!signedOut.includes("<header"), "signed-out rendered a site header");

  const missing = renderToStaticMarkup(createElement(PersonMissing));
  assert(missing.includes("This person is not on the working list."), "missing copy");
  assert(missing.includes('href="/directory"'), "missing page has no way back");
  assert(!missing.includes("Save correction"), "missing page showed a correction form");
  assert(!/\bdelete\s+from\b/i.test(missing), "missing page rendered delete from");
}

function main(): void {
  assertSources();
  assertFixture();
  console.log("person checks passed");
}

main();
