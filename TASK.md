# Dashboard tasks

Phase 1 of [PLAN.md](PLAN.md). Design: [ARCHITECTURE.md](ARCHITECTURE.md). This file is the work list. Update a task's status when it finishes or when its scope changes.

Phase 1 is complete when I3, L3, L4, and U2 are `done`. The presentation tasks further down are a later list. They are not required for Phase 1. L3, L4, and U2 stay `blocked` until the human answers decisions 9, 10, and 3. Wave 1 and Wave 2 still run while those three are blocked. Finishing Wave 2 does not close them, and it does not answer the decisions for the agent.

Zoom, Cloud Automations, secrets, recruitment, payroll, compliance, calendars, and notices are not in this list.

## How to run it with several agents

One agent builds the shell. After that, five agents build five features at the same time. One agent then mounts the features those five finished. When a blocked task is answered, the same lane agent builds that task. The integration agent only adds its nav link.

Inside a lane, run every task that is not `blocked`, in the order written. A `blocked` task is skipped. It is not a reason to stop before L5 or U3. L3 and L4 do not wait on each other. Lanes in the same wave run together.

| Wave | Who runs | Starts when |
|---|---|---|
| 0 | One shell agent, tasks S1–S6 | S1–S6 are `done`. Decisions 1 and 2 are answered. Wave 1 can start. |
| 1 | Five agents, one lane each: D, A, L, C, U | S6 is `done`. Each lane runs every task that is not `blocked`, including L5 and U3. L3, L4, and U2 are skipped only while their decisions are unanswered. If a decision is already answered, that lane runs the task before its lane-complete task. |
| 2 | One integration agent, tasks I1–I2 | D4, A4, L5, C3, and U3 are `done`. |
| Resume | The lane agent that owns the task, then one I3 pass | Decisions 3, 9, and 10 are answered. The leave agent runs L3, then L4. The audit agent runs U2. Those two lanes can run together. One I3 pass then links only the feature that just finished. |

Do not start Wave 1 in an empty `dashboard/`. Five agents will each create the app and overwrite each other.

Each Wave 1 agent may create files only inside its lane folder. It may import `dashboard/src/shell/actor.ts`, `db.ts`, and `audit.ts`. It must not edit those files, another lane, `dashboard/src/shell/nav.ts`, or `db/`.

| Lane | Folder the agent owns |
|---|---|
| Shell | `dashboard/src/shell/` |
| Directory | `dashboard/src/features/directory/` |
| Attendance | `dashboard/src/features/attendance/` |
| Leave | `dashboard/src/features/leave/` |
| Contracts | `dashboard/src/features/contracts/` |
| Audit | `dashboard/src/features/audit/` |
| Integration | `dashboard/src/shell/nav.ts` only |

`nav.ts` is created empty in S5. Feature agents do not add their own imports there. I1 and I3 do.

## Rules for every agent

- Read [PLAN.md](PLAN.md) and [ARCHITECTURE.md](ARCHITECTURE.md) before editing. Do not build from [AUDIT.md](AUDIT.md).
- Do not add a screen, status, role, or table this list does not name.
- Do not use `db push`. Do not grant delete. Do not cascade-delete attendance, leave, corrections, or audit rows.
- Connection strings, the encryption key, national IDs, and bank details stay out of git, the vault, and chat.
- Notes, reasons, and audit detail are ASCII.
- An `EMPLOYEE` session cannot edit the attendance register or approve leave. Reject both on the server. This holds even if a later note asks to allow it.
- Directory writes and leave-balance edits are allowed only for people decision 1 names for that action. Do not treat every role other than `EMPLOYEE` as authorized. Do not invent the permission from the role name.
- Do not commit or push unless the human asks.
- The attendance watch stays a session procedure. Do not arm a schedule.
- Do not mark L3, L4, or U2 `done` while their decision is unanswered. Do not build them inside I1 or I2.

## Decisions that gate a task

| Decision | Gates | Everything else |
|---|---|---|
| 1. Who signs in, which role, and who may change the directory, correct attendance, or edit leave balances | S3 | Answered. `hr@pixelette.tech` is `HR`. `admin@pixelette.tech` is `ADMIN`. Both may change the directory, correct attendance, and edit leave balances. Neither needs an `employees` row. Ammar and Bilal stay `EMPLOYEE` rows with no dashboard login. |
| 2. Framework and sign-in provider | S2 | Answered. Next.js and Auth.js email and password. No public sign-up. Forgot password for both accounts. |
| 3. Export file format | U2 | Answered. CSV for a start date and an end date. One export writes one `export` audit row. The audit agent runs U2, then I3 adds the nav link. |
| 9. Who files a leave request | L3 | Answered. `hr@pixelette.tech` and `admin@pixelette.tech` may file. The HR agent does not. The leave agent runs L3, then I3 adds the nav link. |
| 10. Who may reject, cancel, or act with a null manager | L4 | Answered. Both accounts may approve, reject, and cancel. Both may take the manager step when `manager_id` is null. The leave agent runs L4, then I3 adds the nav link. |

Decisions 4, 5, 6, 7, and 8 do not gate this list. Do not build a secrets screen, a deletion job, or a Zoom matcher.

## Wave 0 — Shell

Status values: `todo`, `blocked`, `doing`, `done`.

### S1. App login on Neon

- Status: `done`
- Depends on: nothing
- Owns: the Neon login only. No application files.
- Work: create a login that inherits the `hr_app` grants and nothing broader. Store the connection string in an env file that git ignores. Confirm it can `select` from `employees`. Confirm `update` and `delete` are rejected on `audit_log` and `attendance_corrections`. Confirm `delete` is rejected on `employees`, `employee_secrets`, `attendance_records`, `attendance_breaks`, `leave_requests`, `leave_balances`, and `contract_requests`.
- Done when: the two employees are readable, and each of those rejected statements fails in the database.

### S2. Application shell

- Status: `done`
- Depends on: S1, and the human's choice of framework and sign-in provider. Both are settled: Next.js, Auth.js email and password, no public sign-up, forgot password for both accounts.
- Owns: `dashboard/` project files, except the feature folders
- Work: create the app in `dashboard/` with the chosen framework. It reads Neon through the env connection. It does not read `db/*.sql` at runtime. Vercel Root Directory stays `dashboard`.
- Done when: the app starts locally and a server-side query returns Ammar Hanif and Syed Bilal Rashid.

### S3. Actor and permission gate

- Status: `done`
- Depends on: S2, and the human's list of who signs in, which one of the five role names each signer has, and which of those people may change the directory, correct attendance, and edit leave balances. That list is settled: `hr@pixelette.tech` is `HR`, `admin@pixelette.tech` is `ADMIN`, and both have all three permissions.
- Owns: `dashboard/src/shell/actor.ts`
- Work: store that list in the shell. Sign-in produces an actor id, the role the human wrote, and the three permissions the human set. A signer with no `employees` row is valid. Do not insert an employee to hold the role. Do not copy the sign-in role onto an existing employee row. `requireActor()` runs on the server. Helpers expose the three permissions. Do not invent roles or permissions for Rana, Gulnaz, or Ammar. Do not store Slack user `U0BE15JE5L5` on Ammar's row.
- Done when: a signed-in request exposes the actor, the role the human wrote, and the three permissions, including for a signer who has no employee row. A missing session is rejected before any write. No new employee row was created for that signer.

### S4. Transaction and audit helper

- Status: `done`
- Depends on: S2
- Owns: `dashboard/src/shell/db.ts`, `dashboard/src/shell/audit.ts`
- Work: one transaction helper. One `insertAudit(actor, action, entityType, entityId, detail)` that inserts `audit_log` and never updates or deletes it. `action` is only `view`, `decrypt`, `export`, or `write`. Detail is ASCII and contains no national ID, bank detail, or salary.
- Done when: a feature can call these two functions and cannot import a raw delete.

### S5. Empty feature slots

- Status: `done`
- Depends on: S2
- Owns: `dashboard/src/shell/nav.ts`, and empty directories `dashboard/src/features/{directory,attendance,leave,contracts,audit}/`
- Work: `nav.ts` exports an empty list. The home screen renders that list. Feature folders each contain a `README` of one line naming the lane. No feature UI.
- Done when: the app shows a home screen with no feature links, and the five folders exist.

### S6. Shell is ready for parallel work

- Status: `done`
- Depends on: S1, S2, S3, S4, S5
- Owns: nothing new
- Work: confirm the checks below. Do not start a feature.
- Done when: all five are true.
  - The app boots and reads the two employees.
  - Sign-in yields an actor, the role the human wrote, and the three permissions from decision 1, including for a signer who has no employee row.
  - `insertAudit` appends a row.
  - Feature agents have separate folders.
  - `nav.ts` has no feature imports yet.

## Wave 1 — Five agents at once

Start only after S6 is `done`. Give each agent its lane and this file. Tell it not to leave its folder.

### Lane D — Directory

#### D1. Working list

- Status: `done`
- Depends on: S6
- Owns: `dashboard/src/features/directory/`
- Work: list employees with `deleted_at` null, both `active` and `left`. Show name, work email, Slack user id, role, manager, start date, and status. Ammar and Bilal appear with empty start date and manager.
- Done when: both people are visible, and a row with `deleted_at` set is absent from this list.

#### D2. Create and edit

- Status: `done`
- Depends on: D1 and S3
- Owns: the same folder
- Work: create and edit the fields in D1. Role is the one column, limited to the five check values. Work email and Slack user id stay unique among rows that are not soft-deleted. Allow the write only when decision 1 named that actor for directory changes. Reject every other actor on the server, including an `EMPLOYEE` the human did not name and a non-employee the human did not name.
- Done when: an actor the human named can set a start date and a manager on an existing row, and an actor the human did not name is rejected.

#### D3. Left versus soft-delete

- Status: `done`
- Depends on: D2
- Owns: the same folder
- Work: `left` changes `status` and leaves `deleted_at` null, so the person stays on the working list. Soft-delete sets `deleted_at` and does not run a SQL `DELETE`. Attendance, leave, and audit rows stay.
- Done when: a left person still appears, and a soft-deleted person does not. Their historical rows are still in Neon.

#### D4. Directory lane complete

- Status: `done`
- Depends on: D3
- Done when: D1–D3 hold, and this lane has not edited another feature folder or `nav.ts`.

### Lane A — Attendance

#### A1. Register for a date

- Status: `done`
- Depends on: S6
- Owns: `dashboard/src/features/attendance/`
- Work: for a chosen date, show each current `attendance_records` row: check-in, check-out, net hours, source, note, breaks, and one of the ten statuses. Read `attendance_day_summary` when it returns a row. When it returns nothing, show zero for every status count. Show active headcount as `status = 'active'` and `deleted_at is null`. Do not invent a person who has no employee row. Export a read function from `dashboard/src/features/attendance/query.ts` that returns that same register: rows, breaks, summary counts, and headcount. The audit lane may import `query.ts`. It must not edit this folder.
- Done when: a date with no attendance rows shows zeros, and the headcount includes the two active employees. A date that has rows shows those rows' check-in, check-out, net hours, source, note, breaks, and one status, matching Neon. `query.ts` returns the same result.

#### A2. Correction

- Status: `done`
- Depends on: A1, S3, S4
- Owns: the same folder
- Work: resolve `Pending HR Review` and correct a current row in one transaction: insert `attendance_corrections` (field, previous, new, ASCII reason, actor), upsert the attendance row, `insertAudit` with action `write`. Never update or delete a correction. Reject a check-out earlier than check-in. Reject every `EMPLOYEE` actor. Also reject any other actor decision 1 did not name for attendance corrections.
- Done when: the previous correction row is still present after a second change, the current attendance row shows the new value, and the transaction appended an `audit_log` row with action `write`. A check-out earlier than check-in is rejected and writes neither row. An `EMPLOYEE` actor is rejected. An actor the human did not name is rejected.

#### A3. Breaks without duplicates

- Status: `done`
- Depends on: A2
- Owns: the same folder
- Work: insert `attendance_breaks` only when that record does not already have the same `started_at`. Do not delete a break.
- Done when: submitting the same break twice leaves one row.

#### A4. Attendance lane complete

- Status: `done`
- Depends on: A3
- Done when: A1–A3 hold, `query.ts` is in place for U2, and this lane has not edited another feature folder or `nav.ts`.

### Lane L — Leave

#### L1. Request list

- Status: `done`
- Depends on: S6
- Owns: `dashboard/src/features/leave/`
- Work: list `leave_requests` with the employee the request belongs to (`employee_id`), type, dates, status, manager, and the two notes. Types and statuses stay inside the migration checks. An empty list is valid. Do not create a request in this task.
- Done when: the list matches Neon, including the employee on each row, and including when there are no rows.

#### L2. Balances

- Status: `done`
- Depends on: L1 and S3
- Owns: the same folder
- Work: show and edit `sick_days`, `casual_days`, and `probation` for a person. Saving `probation` does not change the day counts. The screen does not call the numbers confirmed policy. Allow the edit only when decision 1 named that actor for leave-balance edits. Reject every other actor on the server.
- Done when: a probation toggle leaves sick and casual days at the values they had before the save. An actor the human did not name is rejected.

#### L6. Leave policy balances and yearly reset

- Status: `done`
- Depends on: L2, L3, L4
- Owns: `dashboard/src/features/leave/`, directory create seed in `dashboard/src/features/directory/writes.ts`, migration `009_leave_balances_policy`
- Work: add `annual_days` (14) and `paternity_days` (5) plus `balance_year`; widen leave types with `annual` and `paternity`; dashboard edits all four day counts; seed balance on directory create; deduct weekdays on approve for sick/casual/annual/paternity; Neon `reset_leave_balances_for_year`; document cloud job **HR leave balance year reset** (`0 19 31 12 *` UTC).
- Done when: leave check passes; reset is idempotent; docs list the job.

#### L3. File a request

- Status: `done`
- Depends on: L1, and the human's answer for who creates the row. It does not depend on L4. Answered: `hr@pixelette.tech` and `admin@pixelette.tech` may create the row. The HR agent does not.
- Owns: the same folder
- Who runs it: the leave agent, after decision 9 is answered. Not the integration agent.
- Work: create a request only for the actor decision 9 names. Type is `sick`, `casual`, `emergency`, or `other`. Initial status is `pending_manager`. Do not approve from this task. Email stays outside the app.
- Done when: the named actor can create one row for an employee, and any other actor is rejected on the server. This task does not send email and does not approve the request. L4 is the approval control.

#### L4. Move a request

- Status: `done`
- Depends on: L1, and the human's answers for reject, cancel, and a null `manager_id`. It does not depend on L3. Answered: both accounts may approve, reject, and cancel, and both may take the manager step when `manager_id` is null.
- Owns: the same folder
- Who runs it: the leave agent, after decision 10 is answered. Not the integration agent.
- Work: enforce the written path, manager then HR, plus the answers in decision 10. Store `manager_note` and `hr_note`. The database check does not enforce this order, so the app must. An `EMPLOYEE` cannot approve leave, including another person's request.
- Done when: a request follows only the transitions the human allowed, and any employee approval attempt is rejected.

#### L5. Unblocked leave work is complete

- Status: `done`
- Depends on: L2
- Done when: L1 and L2 hold, and this lane has not edited another feature folder or `nav.ts`. L3 is either still `blocked` on decision 9 or already `done` because that decision was answered. L4 is either still `blocked` on decision 10 or already `done`. L5 does not build L3 or L4, and it does not mean Phase 1 is complete.

### Lane C — Contracts

#### C1. Open queue

- Status: `done`
- Depends on: S6
- Owns: `dashboard/src/features/contracts/`
- Work: list `contract_requests`. Open rows are easy to see. Show subject, employee when set, status, Drive link, and `closed_at`. A missing Drive link and a null `closed_at` are valid.
- Done when: an open row with no link is visible.

#### C2. Status and closed time

- Status: `done`
- Depends on: C1
- Owns: the same folder
- Work: a person sets status to `open`, `sent`, `completed`, or `voided`. `completed` and `voided` set `closed_at` to now. `open` and `sent` set `closed_at` null. Do not call DocuSign. Do not create or void an envelope.
- Done when: moving a row to `completed` stores `closed_at`, and moving it back to `open` clears `closed_at`.

#### C3. Contracts lane complete

- Status: `done`
- Depends on: C2
- Done when: C1 and C2 hold, and this lane has not edited another feature folder or `nav.ts`.

### Lane U — Audit

#### U1. Audit list

- Status: `done`
- Depends on: S6
- Owns: `dashboard/src/features/audit/`
- Work: read-only list of `audit_log`: actor, action, entity, detail, time. No update and no delete control. The server does not offer a delete.
- Done when: rows written by the shell helper appear, and the page has no way to remove one.

#### U2. Attendance export

- Status: `done`
- Depends on: U1, A4, and the human's file format. Answered: CSV for a start date through an end date. A4 is `done`.
- Owns: the same folder. Import the register from `dashboard/src/features/attendance/query.ts`. Do not edit the attendance folder. If A4 is not `done`, wait for it. Do not write a second query.
- Who runs it: the audit agent, after decision 3 is answered and A4 is `done`. Not the integration agent.
- Work: export the register as CSV for each day from the start date through the end date. Call `readAttendanceRegister` once per day. Reject a range whose end is before its start. `insertAudit` with action `export` for that export. Do not edit the attendance folder.
- Done when: one export produces one new `export` audit row and does not change attendance rows.

#### U3. Unblocked audit work is complete

- Status: `done`
- Depends on: U1
- Done when: U1 holds, and this lane has not edited the attendance folder or `nav.ts`. U2 is either still `blocked` on decision 3 or already `done` because that decision was answered and A4 is `done`. U3 does not build U2, and it does not mean Phase 1 is complete.

## Wave 2 — Integration

One agent, after D4, A4, L5, C3, and U3 are `done`. This wave does not build L3, L4, or U2.

### I1. Mount the features that are already done

- Status: `done`
- Depends on: D4, A4, L5, C3, U3
- Owns: `dashboard/src/shell/nav.ts` only
- Work: import directory, attendance, the leave list, leave balances, contracts, and the audit list. Also import filing, leave moves, or export when that task is already `done`. Do not rewrite feature folders. Do not build a task that is still `blocked`.
- Done when: the six always-ready surfaces are reachable. Each of L3, L4, and U2 is linked if it is `done`, and absent from the nav if it is still `blocked`.

### I2. Check the mounted work

- Status: `done`
- Depends on: I1
- Owns: nothing new. Fix only a wiring break inside `nav.ts`. Send a feature bug back to that lane.
- Work: walk the mounted items against [PLAN.md](PLAN.md) Phase 1. Do not answer decisions 3, 9, or 10.
- Done when: the mounted surfaces match the checks below. I2 being `done` does not complete Phase 1.
  - The two employees are editable by an actor decision 1 named for directory changes. Soft-delete leaves the working list. `left` stays on it.
  - A date with attendance rows matches Neon, including breaks. A date with no rows shows zeros. A correction keeps history, rejects a check-out before check-in, and appends an audit `write`. A repeated break stays one row. An `EMPLOYEE` cannot edit the register.
  - The leave list shows the employee on each request. Balances work, and a balance edit rejects an actor decision 1 did not name. If L3 is `done`, filing matches decision 9 and does not send or approve email. If L4 is `done`, moves match decision 10 and an employee cannot approve leave. If either is still `blocked`, leave it blocked.
  - An open contract with no Drive link is visible. `completed` and `voided` store `closed_at`.
  - The audit list has no delete. The app cannot delete or update audit or correction rows. If U2 is `done`, one export appends an audit `export` and does not change attendance. If U2 is still `blocked`, leave it blocked.
  - No secrets screen exists.
  - No schedule was armed.

### I3. Mount resumed tasks, one pass at a time

- Status: `done`. Three passes linked filing, leave moves, and attendance export. No feature folder was edited.
- Depends on: I1. A pass starts only when one of L3, L4, or U2 is `done` and I1 did not already link it. One pass at a time, so two agents do not edit `nav.ts` together.
- Owns: `dashboard/src/shell/nav.ts` only
- Work: add the link for this pass only. Do not build the feature. Do not wait for the other two tasks.
- Pass complete when: the one feature this pass was started for is linked, and its folder was not edited. The pass does not fail because the other two are still `blocked`.
- Done when: filing, leave moves, and export are each linked, by I1 or by a pass.

Phase 1 is complete when I2 is `done`, L3, L4, and U2 are `done`, and I3 is `done`. I2 does not have to be re-checked under a rule that those three are still `blocked`.

## Dashboard presentation

[PLAN.md](PLAN.md) section "Dashboard presentation". The reference is `dashboard/design/dashboard.html`. Do not seed its sample roster. Do not add a table, a status, or a job. Do not edit `db/`. Do not edit `dashboard/src/features/zoom/`.

Phase 1 lanes are already `done`. These tasks restyle and reassemble those screens. A lane that changes visible copy updates that lane's own check in the same task. It does not delete a write, permission, or audit test to make a restyle pass.

## How to run the presentation with several agents

One agent builds the shell. Six agents then restyle six areas at the same time. Two agents then finish the person page and the sidebar links. They can run together.

| Wave | Who runs | Starts when |
|---|---|---|
| P0 | One shell agent, PS1–PS2 | Phase 1 is complete. |
| P1 | Six agents, one lane each: PD, PA, PL, PC, PU, PT | PS2 is `done`. |
| P2 | Two agents: PP and PI | PD2, PA3, PL2, PC2, PU2, and PT2 are `done`. |

Do not start P1 before PS2. Six agents will each restyle the shell and overwrite each other.

A P1 agent may create files only inside its lane folder, plus the one app route named on its task. It may import another lane's exported read or action. It must not edit that lane, `dashboard/src/shell/nav.ts`, `dashboard/src/app/layout.tsx`, `dashboard/src/app/globals.css`, or `db/`.

| Lane | Folder the agent owns |
|---|---|
| Shell | `dashboard/src/shell/` except `nav.ts`, plus `dashboard/src/app/layout.tsx` and `dashboard/src/app/globals.css` |
| Today | `dashboard/src/features/today/` and `dashboard/src/app/page.tsx` |
| Directory | `dashboard/src/features/directory/` and `dashboard/src/app/directory/page.tsx` |
| Attendance | `dashboard/src/features/attendance/` and `dashboard/src/app/attendance/page.tsx` |
| Leave | `dashboard/src/features/leave/` and `dashboard/src/app/leave/` |
| Contracts | `dashboard/src/features/contracts/` and `dashboard/src/app/contracts/page.tsx` |
| Audit | `dashboard/src/features/audit/` and `dashboard/src/app/audit/` |
| Person | `dashboard/src/features/person/` and `dashboard/src/app/directory/[id]/page.tsx` |
| Integration | `dashboard/src/shell/nav.ts` and the nav list in `dashboard/scripts/shell-check.ts` |

`app/directory/page.tsx` and `app/directory/[id]/page.tsx` are different files. The directory lane does not create the `[id]` route. The person lane does not edit `page.tsx` beside it.

## Rules for every presentation agent

- Read the "Dashboard presentation" section of [PLAN.md](PLAN.md) before editing.
- Brand is `#661a8f`. Secondary, darker, is `#4c1469`. Tertiary, lighter, is `#f3eaf8`. Light and dark use those three. A status chip uses a brand fill only. The status text stays the word. Do not add a green, red, or blue status color.
- Titles use Newsreader, then Newsreader Fallback. Body, tables, and controls use Outfit, then Outfit Fallback.
- Do not render a second site header. The shell header is the only one. The screen title is an `h2`.
- Keep the current server actions. Do not add a second attendance or export query.
- Notes and audit detail stay ASCII. An `EMPLOYEE` session still cannot correct attendance or approve leave.
- Do not commit or push unless the human asks.
- Do not arm a schedule.

## Wave P0 — Shell

### PS1. Chrome, type, and color

- Status: `done`
- Depends on: Phase 1 complete
- Owns: `dashboard/src/app/layout.tsx`, `dashboard/src/app/globals.css`, and new files under `dashboard/src/shell/` except `nav.ts`
- Work: load Newsreader and Outfit with `next/font` and apply the two family stacks. Put the three brand colors on light and dark themes. The root layout is a sidebar plus a header plus the page. The sidebar renders `nav` from `nav.ts` and does not edit that file. The header shows the Pakistan date, the signed-in email, a light/dark control, and sign out. Keep the class names the current feature views already use, and add the new shell classes beside them. Sign-in stays Auth.js. Do not edit `app/page.tsx`.
- Done when: a signed-in page shows the sidebar and the header, a signed-out visit still reaches sign-in, and `nav.ts` is unchanged.

### PS2. Shell is ready for parallel restyles

- Status: `done`
- Depends on: PS1
- Owns: `dashboard/src/app/sign-in/page.tsx` and `dashboard/src/app/forgot-password/page.tsx`
- Work: those two pages use the same colors and type. They do not gain a second header. Do not start a feature.
- Done when: PS1 holds, and neither page imports a feature folder.

## Wave P1 — Six agents at once

### PD1. People list

- Status: `done`
- Depends on: PS2
- Owns: the directory lane files
- Work: the working list uses the shell. The visible nav label becomes People. Keep create, `left`, and soft-delete. `DirectoryList` keeps the `data-slack`, `data-start-date`, `data-manager`, `data-role`, and `data-status` attributes, and the visible words Work email, Slack user id, Start date, and Status. Do not render `U0BE15JE5L5`. Do not create `app/directory/[id]/page.tsx`.
- Done when: `npx tsx src/features/directory/check.ts` passes.

### PD2. Directory lane complete

- Status: `done`
- Depends on: PD1
- Owns: nothing new
- Done when: PD1 holds, and this lane has not edited another lane, `nav.ts`, `layout.tsx`, or `globals.css`.

### PA1. Employee history read

- Status: `done`
- Depends on: PS2
- Owns: `dashboard/src/features/attendance/query.ts` and the history case in `check.ts`
- Work: export `readEmployeeAttendance(employeeId)`. It returns that employee's stored attendance rows, newest first, at most 14. Each row has the register fields: times, net hours, source, note, breaks, and one status. Do not invent a date that has no row. Do not change `readAttendanceRegister`.
- Done when: the existing attendance write tests still pass, and a new check shows the read returns at most 14 stored rows and does not invent a date.

### PA2. Attendance register

- Status: `done`
- Depends on: PA1
- Owns: the attendance view, screen, and `app/attendance/page.tsx`
- Work: one date, the stored rows only, the day summary, and the active headcount. A row links to `/directory/{employeeId}`. An empty day shows zero counts, the headcount, and the sentence `No attendance rows for this date.` It does not list Ammar and it does not show a correction form. Keep the date control. The correction form moves to the person page, so update the view assertions in `check.ts` that required `Save correction` on the register. Do not delete the tests that call `correctAttendance`, reject a check-out before check-in, reject an `EMPLOYEE`, or reject a duplicate break.
- Done when: `npx tsx src/features/attendance/check.ts` passes, and the register does not write a status.

### PA3. Export on the attendance screen

- Status: `done`
- Depends on: PA2
- Owns: the attendance screen only
- Work: render the existing audit export form on the attendance screen. A start date through an end date, `readAttendanceRegister` once per day, one `export` audit row. Do not write a second query. Do not edit the audit folder. `/audit/export` stays.
- Done when: the attendance screen imports the audit export, and the attendance check still passes.

### PA4. Attendance lane complete

- Status: `done`
- Depends on: PA3
- Owns: nothing new
- Done when: PA1–PA3 hold, and this lane has not edited another lane or `nav.ts`.

### PL1. One leave page

- Status: `done`
- Depends on: PS2
- Owns: the leave lane files
- Work: `/leave` shows the request list, the file form, the move form, and the balances. Compose the existing components. Do not put Approve on the file form or on the request-list component. The manager step remains Send to HR when `leaveMovesFor` returns that move. Approve is only the HR step. A rejection still needs a typed reason. When `manager_id` is set, these two accounts do not get the manager step. Filing still starts at `pending_manager`. Keep the probation save and the days save as two forms. The probation form posts no day counts. The days form posts no probation flag. Keep the sentence `Starting settings, not confirmed policy.` `/leave/balances` redirects to `/leave#balances`.
- Done when: `npx tsx src/features/leave/check.tsx` passes.

### PL2. Leave lane complete

- Status: `done`
- Depends on: PL1
- Owns: nothing new
- Done when: PL1 holds, and this lane has not edited another lane or `nav.ts`.

### PC1. Contract queue

- Status: `done`
- Depends on: PS2
- Owns: the contracts lane files
- Work: restyle the queue inside the shell. Keep the visible words the check already requires: Open, Save status, No Drive link, Not closed, and the open section. `completed` and `voided` still set `closed_at`. `open` and `sent` still clear it. Change the nav label from `Contract queue` to `Contracts` and update that assertion in `check.ts` in this same task. Do not import another feature. Do not mention DocuSign or an envelope.
- Done when: `npx tsx src/features/contracts/check.ts` passes.

### PC2. Contracts lane complete

- Status: `done`
- Depends on: PC1
- Owns: nothing new
- Done when: PC1 holds, and this lane has not edited another lane or `nav.ts`.

### PU1. Audit list and export route

- Status: `done`
- Depends on: PS2
- Owns: the audit lane files
- Work: the audit list stays read-only and shows actor, action, entity, detail, and time. `/audit/export` still renders the ranged export. There is no delete. In `check.ts`, stop requiring the source text `attendanceExportNav` inside `nav.ts`. Assert instead that the export page still exists and the export behavior test is unchanged: one export, one `export` audit row, attendance rows unchanged.
- Done when: `npx tsx src/features/audit/check.ts` passes, and the check no longer reads `nav.ts` for the export link.

### PU2. Audit lane complete

- Status: `done`
- Depends on: PU1
- Owns: nothing new
- Done when: PU1 holds, and this lane has not edited another lane or `nav.ts`.

### PT1. Today

- Status: `done`
- Depends on: PS2
- Owns: `dashboard/src/features/today/`, `dashboard/src/app/page.tsx`, and the home assertions in `dashboard/scripts/sign-in-check.ts`
- Work: Today is the Asia/Karachi date from the attendance date helper. Four counts, then the rows that need a person. Needs you is an attendance row in `Pending HR Review` or `Sick Leave (Pending Medical Certificate)`, a leave request in `pending_hr`, or a leave request in `pending_manager` whose `manager_id` is null. After 22:00 Asia/Karachi, a stored row with a check-in and no check-out is listed as no checkout. That line does not write a status. Present, Late, and On leave come from the summary when it exists, otherwise zero. On leave is `Approved Leave` plus `Casual Leave` plus `Sick Leave (Verified)` plus `Sick Leave (Pending Medical Certificate)`. Under the counts, show recorded rows and active headcount from `readAttendanceRegister`. Do not list Late, Early Departure, `Absent / LWOP`, or `Unauthorized Absence` as tasks. Do not invent a person who has no attendance row. Import `readAttendanceRegister` and `listLeaveRequests`. Do not edit those lanes. An attendance row links to `/directory/{employeeId}`. A leave row links to `/leave`. In `sign-in-check.ts`, change only the assertions about the home HTML. Do not change the password reset assertions. The home no longer shows the permission dump, `No features are linked.`, or an empty feature nav.
- Done when: `npx tsx src/features/today/check.ts` covers each included needs-you case and each excluded case, and the password assertions in `sign-in-check.ts` are untouched.

### PT2. Today lane complete

- Status: `done`
- Depends on: PT1
- Owns: nothing new
- Done when: PT1 holds, and this lane has not edited `layout.tsx`, `globals.css`, or `nav.ts`.

## Wave P2 — Person page and sidebar

PP and PI run together. Neither edits the other's files.

### PP1. Person record

- Status: `done`
- Depends on: PA1
- Owns: `dashboard/src/features/person/` and `dashboard/src/app/directory/[id]/page.tsx`
- Work: call `readEmployeeAttendance`. Show source, note, breaks, and those rows. The correction form calls the existing attendance action. One transaction, a new correction row, the current row updated, an audit `write`. A check-out before check-in is rejected. A repeated break is not inserted. Notes stay ASCII. The same page edits the directory fields that exist now, including Slack user id, `left`, and soft-delete, through the existing directory actions. Create stays on the people list. Do not edit the attendance or directory folders. Add `check.ts` that renders the page from a fixture and asserts Save correction, Slack user id, and no `delete from`.
- Done when: `npx tsx src/features/person/check.ts` passes, and the attendance and directory checks still pass without edits in those folders.

### PI1. Six sidebar links

- Status: `done`
- Depends on: PD2, PA4, PL2, PC2, PU2, PT2
- Owns: `dashboard/src/shell/nav.ts` and the mounted-list assertions in `dashboard/scripts/shell-check.ts`
- Work: the sidebar list is Today `/`, Attendance `/attendance`, People `/directory`, Leave `/leave`, Contracts `/contracts`, and Audit `/audit`. `nav.ts` must still import `directory`, `attendance`, `leave`, `contracts`, and `audit`, and it must still include the text `directoryNav` and `attendanceNav`. It must not include `attendanceExportNav`. Update `shell-check.ts` to require these six links and no longer require the nine-link list. Do not edit a feature folder.
- Done when: `npm run shell-check` passes, and `npx tsx src/features/attendance/check.ts`, `npx tsx src/features/directory/check.ts`, and `npx tsx src/features/audit/check.ts` pass.

### PI2. Presentation is linked

- Status: `done`
- Depends on: PP1 and PI1
- Owns: nothing new
- Work: confirm the six screens and the person route. Do not add a feature.
- Done when: all of the following hold.
  - Today shows the four counts, the headcount line, and only the needs-you rows. An empty attendance day shows zeros and does not invent a person.
  - The register links to `/directory/{employeeId}`. The person page corrects through the existing action and edits the directory fields, including Slack user id and soft-delete.
  - Leave still files at `pending_manager`, keeps two balance saves, and follows decision 10.
  - Contracts still set `closed_at` for `completed` and `voided`.
  - Audit has no delete. The ranged export still writes one `export` row and does not change attendance. `/audit/export` still renders.
  - No secrets screen exists. No schedule was armed. No sample roster was inserted.
