# Plan

Build the dashboard as the system of record, then let Zoom events and a day-close automation write and report attendance without this machine staying on. The design is [ARCHITECTURE.md](ARCHITECTURE.md). The retired app is [AUDIT.md](AUDIT.md) and is not a backlog.

Do not add a feature this plan does not name. Where a rule is unconfirmed, store the human's decision. Do not codify a guess.

## Already done

- Pix Vault `operational-hr-vault` is the project memory. Slack, Gmail, Drive, and Neon are connected on this project. DocuSign is not.
- Migration `db/migrations/001_hr_first_slice.sql` is applied to Neon `hr-manager` (`long-smoke-54327254`).
- `db/attendance-writes.sql` is the attendance write shape. `skills/hr-meeting-watch` is the procedure reference for shift rules and file-before-the-flag. Cloud morning/evening jobs write attendance for people already in `employees`; the day report cloud job sends the report to Rana Asif (`U02R5LH0UKV`) and Gulnaz Akhtar (`U0C45HFUZDE`).
- Ammar Hanif and Syed Bilal Rashid are active employees. Role `EMPLOYEE`. Start date and manager are empty. No national ID, bank detail, or encryption key was stored.
- `dashboard/` is the Next.js app. Sign-in is Auth.js email and password for the two accounts in decision 1. Password hashes are in `dashboard_signers` (migration `002_dashboard_signers`). The home nav lists directory, attendance, leave requests, file leave, leave moves, leave balances, the contract queue, the audit log, and attendance export. Git `origin` is `https://github.com/pixelette-technologies/hr-ai-agent.git`. Day-to-day work is on `develop`. Push only when a person asks.
- A cloud run confirmed Slack, Gmail, and Neon for Cloud Agents. Those connections are separate from this machine. The Zoom forwarder is live. Attendance cloud jobs are armed (schedules live in Cursor Automations, not in git): morning attendance, evening attendance, day report, checkout DM, plus inbox, CEO DM, leave check, and digest.
- The Slack connector is `U0BE15JE5L5`, `hr@pixelette.tech`. Ammar's employee Slack id is `U02RCD68GPJ`. The meeting-watch skill still pairs him with the HR mailbox. Do not copy `U0BE15JE5L5` onto his employee row.
- `hr-agent-handoff` is stale on three facts: it still says Neon has no tables, the directory is empty, and the next cloud job is a noon check. The 7–9 Dec notes supersede those claims. Use the handoff for standing rules. Do not follow its "next session, in order" list.

## Decisions to settle before building the dashboard

A person answers these. The implementation does not pick for them.

1. **Who signs in, and which role.** Answered. Two sign-in accounts, neither of which needs an `employees` row. `hr@pixelette.tech` is `HR`. `admin@pixelette.tech` is `ADMIN`. Both may change the directory, correct attendance, and edit leave balances. There is no public sign-up. Both accounts can reset a forgotten password. Ammar Hanif and Syed Bilal Rashid stay directory rows with role `EMPLOYEE` and do not get a dashboard login. Do not copy a sign-in role onto an employee row. Rana and Gulnaz are not signers. Do not store Slack user `U0BE15JE5L5` on Ammar's row. `employees.role` still allows only `ADMIN`, `HR`, `CEO`, `MANAGER`, `EMPLOYEE`.
2. **App framework and sign-in provider.** Answered. Next.js, with email and password through Auth.js. No public sign-up. Forgot password for `hr@pixelette.tech` and `admin@pixelette.tech`. Vercel will deploy Root Directory `dashboard`. The app talks to Neon and does not load the SQL files at deploy.
3. **Export format.** Answered. CSV that opens in Excel. The person picks a start date and an end date, and the file contains each day in that range. One export writes one `audit_log` row with action `export` and does not change attendance rows. Call `readAttendanceRegister` once per day. Do not edit the attendance folder and do not add a second query.
4. **Leave numbers.** Answered (Pixelette policy). Defaults: annual 14, casual 10, sick/medical 8, paternity 5 working days (“one week”), plus a probation flag. Migration `009_leave_balances_policy`. The screen edits all four day counts; setting `probation` must not rewrite day counts. Jan 1 reset: casual/sick/paternity to defaults; annual = `14 + min(unused, 3)`. Festival/federal holidays are a separate system. Approving `sick`/`casual`/`annual`/`paternity` deducts weekday days from the matching balance; `emergency`/`other` do not. The screen does not mark the numbers as confirmed policy.
5. **Medical-certificate rules.** Same-day prescription and conversion from sick to casual are not confirmed. The leave verifier recommends and escalates. A person sets the status.
6. **Encryption key.** Not chosen. Do not invent one. The secrets screen waits on this decision. The rest of the dashboard does not.
7. **Retention.** No numeric retention period is recorded for attendance or medical certificates. Do not build a deletion job.
8. **Zoom participant to Slack id.** Answered for now. There is no Zoom id column. A join or leave display name becomes `employees.slack_user_id` by a whole-word match on `employees.full_name`. Ignore letter case and extra spaces. The display name matches when its words are a contiguous slice of the full name, in the same order. `Bilal`, `Bilal Rashid`, and `Syed Bilal Rashid` match Syed Bilal Rashid. `Ammar` and `Ammar Hanif` match Ammar Hanif. A single leading or trailing word matches too, so `Syed`, `Rashid`, and `Hanif` match those same rows. Use the row only when `status` is `active`, `deleted_at` is null, `slack_user_id` is set, and exactly one row matches. Zero matches or two matches are reported under "not in the directory" and are not inserted. Do not mark them absent. Phase 2 and Phase 3 use this rule.
9. **Who files a leave request.** Answered. `hr@pixelette.tech` and `admin@pixelette.tech` may create a `leave_requests` row. Any other actor is rejected. The HR agent does not create a request from Slack or email. `hr-inbox` still only drafts. Email stays outside the app, and this task does not approve the request.
10. **Leave actors.** Answered. The written path stays manager, then HR. `hr@pixelette.tech` and `admin@pixelette.tech` may approve, reject, and cancel. When `manager_id` is null, those same two accounts may take the manager step. When a manager is set, that step stays with the manager. An `EMPLOYEE` session cannot approve. Email never approves. The database check still allows any status jump, so the app enforces this path.

## Phase 1 — Dashboard

The task list, the parallel lanes, and the file boundaries are [TASK.md](TASK.md).

The first slice is the tables already on Neon, and the human actions those tables require.

Schema changes, if a settled decision needs one, are a new file under `db/migrations/`. Do not use `db push`. Do not give the app a delete grant. Do not cascade-delete attendance, leave, corrections, or audit rows.

Create the Neon login the app uses so that it has only the `hr_app` grants. Keep the connection string out of git.

### 1. Sign-in

After decision 1 and decision 2: a person signs in, the server knows their role, and later actions record that actor. An employee cannot approve leave or edit the register by being logged in.

### 2. Directory

The working list is rows with `deleted_at` null, both `active` and `left`. Create and edit name, work email, Slack user id, the one role, manager, start date, and status. Remove by setting `deleted_at`, which takes the row off the working list and leaves it in the database. `status = 'left'` does not set `deleted_at`. Unique email and Slack id among people who are not soft-deleted.

The two existing people show up with empty start date and manager. Filling those is a person's edit, not a seed.

### 3. Attendance register

For a chosen date, show each stored employee's current row: check-in, check-out, net hours, source, note, breaks, and one status. Show `attendance_day_summary` for that date when a row exists. When the view returns nothing, show zero counts. Show the active headcount from `status = 'active'` and `deleted_at is null`. An empty day is a valid day. The screen does not invent people who are missing from `employees`.

Statuses stay inside the ten values in the migration. A check-out before check-in is rejected.

### 4. Pending review and corrections

A person can resolve `Pending HR Review` and can correct a current row. The write is one transaction: insert `attendance_corrections` (field, previous, new, ASCII reason, actor), upsert the current attendance row, insert `audit_log` with action `write`. Correction rows are never updated or deleted. Notes stay ASCII. Insert a break only when that start is not already stored on the day's record. There is no delete grant to remove a duplicate.

### 5. Leave

List requests. Types: `sick`, `casual`, `emergency`, `other`, `annual`, `paternity`. Creating a request waits on decision 9. Moving it waits on decision 10. The written path, once those answers exist, is manager then HR. Each step can store its note. Approving a balance-backed type deducts weekdays from `leave_balances`. The inbox procedure keeps drafting emails and does not approve, and it does not insert the row.

Show leave balances and let an authorized person edit annual, casual, sick/medical, and paternity days, plus the probation flag. Saving the flag leaves the day counts unchanged.

### 6. Contracts

List `contract_requests`, with open rows easy to see. Show subject, person when set, status, Drive link, and `closed_at`. A person sets status to `open`, `sent`, `completed`, or `voided`. Setting `completed` or `voided` sets `closed_at`. `open` and `sent` leave `closed_at` null. The screen does not call DocuSign.

### 7. Audit and export

Show `audit_log` as a read-only list. Export the attendance register and insert an `export` audit row for that export. Viewing or decrypting a secret, once that screen exists, inserts `view` or `decrypt`. Audit detail stays ASCII and holds no national ID, bank detail, or salary.

### Phase 1 is done when

- The two employees are visible and editable. A soft-deleted row leaves the working list. A `left` row stays on it.
- A date's attendance and breaks match Neon. A date with no attendance rows shows zero counts, because the summary view returns no row.
- A correction leaves the old correction row in place and changes only the current attendance row. A repeated break is not inserted.
- Leave listing works. Filing and the approve path follow decisions 9 and 10, and email still cannot approve.
- An open contract row is visible, including one with no Drive link and a null `closed_at`. `completed` and `voided` store `closed_at`.
- Export and correction each append an audit row, and the app cannot delete audit or correction rows.
- No secrets screen exists while the key is unset.

The attendance watch still runs in a session. Phase 1 does not replace it and does not arm a schedule.

## Dashboard presentation

Phase 1 already stores the records and the actions. This pass changes how that app looks and how the existing screens sit in one shell. It does not add tables, and it does not change the jobs. The reference is `dashboard/design/dashboard.html`. The sample roster in that file is not seeded.

The shell is the Record layout: sidebar, header, content. Brand is `#661a8f`. Secondary, darker, is `#4c1469`. Tertiary, lighter, is `#f3eaf8`. Light and dark are themes of those three. Status is the word. A chip uses a brand fill only so the row can be scanned. Titles use Newsreader, then Newsreader Fallback. Body, tables, and controls use Outfit, then Outfit Fallback. Load both with `next/font`.

Sidebar: Today, Attendance, People, Leave, Contracts, Audit. Header: the Pakistan date, the signed-in email, light/dark, and sign out. Sign-in stays Auth.js for `hr@pixelette.tech` and `admin@pixelette.tech`. Today is `/`. People is `/directory`. Leave is one page at `/leave` with the request list, file form, moves, and balances. `/leave/balances` redirects there. Attendance keeps its date control. Export stays a start date through an end date, calls `readAttendanceRegister` once per day, and writes one `export` audit row. The form sits on Attendance. `/audit/export` still works.

Today is the Asia/Karachi date. Four counts, then the rows that need a person.

- Needs you is derived. It is an attendance row whose status is `Pending HR Review` or `Sick Leave (Pending Medical Certificate)`, a leave request in `pending_hr`, or a leave request in `pending_manager` whose `manager_id` is null. After 22:00 Pakistan, a stored row with a check-in and no check-out is listed as no checkout. That line does not write a status.
- Present, Late, and On leave come from `attendance_day_summary` when that row exists, otherwise zero. On leave is the sum of `Approved Leave`, `Casual Leave`, `Sick Leave (Verified)`, and `Sick Leave (Pending Medical Certificate)`.
- Under the counts: recorded rows and active headcount, both already returned by the register query.
- Late, Early Departure, `Absent / LWOP`, and `Unauthorized Absence` are not tasks. They stay on Attendance.
- A person can be Present on the register and still sit in Needs you because a leave request is open.
- The register lists stored attendance rows only. A person with no row is not invented and is not marked absent. The headcount line is where that gap shows.

Attendance shows the same register: check-in, check-out, net hours, source, note, breaks, one of the ten statuses, and the day summary. A row opens that person's record. A check-out before check-in is still rejected.

A person opens from People or from a register row. Recent history is that employee's stored attendance rows, newest first, at most 14 dates. Days with no row are not filled in. The page shows source, note, and breaks, and the existing correction: one transaction, a new `attendance_corrections` row, the current row updated, an audit `write`. Notes stay ASCII. A repeated break is not inserted. The same page edits the directory fields that exist now, including Slack user id, `left`, and soft-delete. Create stays on People. Soft-delete still only sets `deleted_at`.

Leave requests, file, and moves use the current server actions. Filing still starts at `pending_manager` and does not approve. Approve, reject, and cancel follow decision 10. A rejection still needs a typed reason. When `manager_id` is set, the manager step is not offered to these two accounts. Balances stay two saves. The server rejects day counts and probation in one write. The screen does not call the numbers policy.

Contracts and audit keep the same fields and status rules, including `closed_at`. Audit stays read-only. Actions on these screens still append audit rows. Nothing deletes audit or correction rows.

Today stacks on a narrow screen. The other pages keep this shell and scroll. The register is the desktop view.

`dashboard/scripts/shell-check.ts` currently requires the nine-link list. `dashboard/scripts/sign-in-check.ts` requires the old home text, including an empty feature nav. `dashboard/src/features/contracts/check.ts` requires the label `Contract queue`. Those three assertions are updated with the shell. The Attendance href and label stay `/attendance` and `Attendance`, which `attendance/check.ts` already requires. No migration. No change to Zoom, channel checkout, or the Slack jobs.

This pass is done when both signers can use Today, the register, a person's history and correction, the directory edits, leave filing and moves, balances, contracts, audit, and a ranged CSV export. A date with no attendance rows still shows zero counts. The server rules above still hold.

## Phase 2 — Zoom forwarder

Deliver join and leave events for meeting `88681417651`. Google Meet stays unused.

Events wait in `zoom_participant_events` on Neon `hr-manager`, added by `db/migrations/003_zoom_participant_events.sql`. A row stores the meeting id, joined or left, the display name, the event time, and the decision 8 label: one `slack_user_id`, or not in the directory. The app role may insert and select those rows, and may not update or delete them. This table is not `attendance_records`.

The forwarder does not write `attendance_records`, does not insert breaks, does not set `source` to `ZOOM`, and does not insert an employee. Until Phase 3, the session remains the only attendance writer and `source` stays `SLACK`. A live read that cannot be done stays unverified. It is not an absence.

Decision 8 is answered. An unmatched or ambiguous display name is stored as not in the directory.

Zoom sends `meeting.participant_joined` and `meeting.participant_left` to `POST /api/zoom` on the deployed dashboard. That route checks Zoom's signature and inserts `zoom_participant_events`. The screens do not watch Zoom. The secret token lives in `ZOOM_WEBHOOK_SECRET_TOKEN` in an env file. It is not in git, the vault, or chat. The app is created on the Zoom account that owns meeting `88681417651` and is not published to the Marketplace. Every other meeting id is dropped.

## Phase 3 — Cloud attendance jobs

These run without the laptop. Schedules are Cursor Automations crons in **UTC** (Pakistan is UTC+5). One automation accepts only one cron trigger; morning uses `5,15 8 * * 1-5` so both 13:05 and 13:15 fire. The Zoom forwarder from Phase 2 feeds `zoom_participant_events`. Function `apply_zoom_attendance(date)` (migrations `004`–`007`) and `apply_channel_checkout` (`008`) stay on Neon.

**Priority:** Slack `#remote-attendance` wins over Zoom for check-in, breaks, and checkout. Zoom is fallback when Slack has no evidence. People may leave Zoom for other meetings, so Zoom leave/rejoin is not the preferred break source. Breaks are measured from Slack `Break` / `Back` posts (case-insensitive): `Break` starts; `Back` ends at message time; `Back at HH:MM` ends at that Asia/Karachi clock time; `Back N mint/min/mins/minutes ago` ends at now minus N minutes. Only the poster’s own employee row.

1. **HR morning attendance** (renamed from HR Zoom attendance writer). Weekdays at **13:05 and 13:15** Asia/Karachi (`5,15 8 * * 1-5` UTC). Neon + Slack. Intended for **check-in only**. Reads `#remote-attendance` for check-in; Slack check-in wins and is stored as source `SLACK`. For people with no Slack check-in, calls `apply_zoom_attendance` for today’s Asia/Karachi date. That function can also insert Zoom leave/rejoin breaks and a partial checkout from events so far — a known Neon limit until the function stops writing breaks on morning runs. Evening Slack `Break`/`Back` still wins when Slack evidence exists. On time is a first check-in at or before 13:05 every day, including Friday; later is `Late`. Does not invent status, mark absent, or insert employees. Does not let Zoom overwrite Slack or corrected rows. Leave check stays at **13:20** so it runs after these two folds.
2. **HR evening attendance**. Weekdays at **22:15** Asia/Karachi (`15 17 * * 1-5` UTC). Neon + Slack. Separate job (second cron cannot share the morning automation). Owns **breaks and checkout** for the day: Slack first from `#remote-attendance`; Zoom `apply_zoom_attendance` only as fallback where Slack has no break/checkout evidence. After 22:00, a checkout before 22:00 is `Early Departure`. When both late and early apply, status is `Early Departure` and the note says `late check-in`. Screen sharing is not recorded. Does not DM people and does not send the executive report.
3. **HR day attendance report**. Weekdays at **22:20** Asia/Karachi (`20 17 * * 1-5` UTC). After the evening fold, reads `attendance_day_summary` and active headcount (`status = 'active'` and `deleted_at is null`). When the summary view returns no row, recorded counts are zero. Includes today’s Zoom names with `not_in_directory`. Sends to Rana Asif (`U02R5LH0UKV`) and Gulnaz Akhtar (`U0C45HFUZDE`) only. Not Ammar. Not `#remote-attendance`.
4. **HR checkout DM**. Weekdays at **22:25** Asia/Karachi (`25 17 * * 1-5` UTC). Follow-up only. Breaks from Slack only — does not treat Zoom leave/rejoin as breaks. DMs a person with a Slack `Break` and no matching `Back`. DMs a person with check-in and no checkout; if `#remote-attendance` has their checkout clock time, applies it via `apply_channel_checkout` (correction first so Zoom does not put the Zoom time back). “Yesterday” or a named date updates that day; no clock time is not written. Soft HR tone. Does not send the day report.
5. **10 Dec 2026 exception.** Syed Bilal Rashid (`U09CK74P961`) check-in stays 13:00 Asia/Karachi. Zoom events at or before 16:29 Pakistan time that day were tests and are ignored for check-in, checkout, and breaks.

There is **no** every-15-minute writer. Once these jobs are armed, the session stops writing attendance and stops sending this report. The file-before-the-flag check still applies before any later pass marks someone absent. The Chrome fallback cannot run in a cloud job. If that check cannot run, the status is `Pending HR Review`, not an absence.

6. **HR leave balance year reset.** Cron UTC `0 19 31 12 *` → **00:00 Asia/Karachi on 1 January**. Neon only. Calls `reset_leave_balances_for_year(<Asia/Karachi year at run time>)` (migration `009`). Idempotent via `balance_year`. No Slack. No Pix Vault.

Other cloud jobs (inbox hour, CEO DM watch, leave check, digest) are also armed; their schedules are not in git. Adnan invoice watcher, screening/doc QA channel trigger, renewals, and DocuSign stay off until asked.

## Secrets, when a key exists

Independent of Zoom. Blocked until a person supplies the key through a secret store, not through the vault, git, or chat.

Then add the screen for `employee_secrets`. Values are optional. Stored form is `v1:` AES-256-GCM. Decrypt throws on a missing key, a bad tag, or a value without the prefix. Opening a value writes `decrypt` on `audit_log`. Plaintext is not logged and is not written to the vault.

## Later, already named

Start these only after Phase 1 is in use. Each one needs its own schema migration. None of these tables exist.

### Recruitment

The shape `hr-screen` already assumes, and nothing beyond it:

- A job: title, skills, minimum experience, salary band, notice expectations.
- An advisory score with reasons a person can read. `isAiGenerated=false`.
- Stage changes only by a person in the dashboard. A rejection stores a human-typed reason.
- The session procedure keeps refusing to advance or reject on someone's behalf.

### Payroll

Only the constraints already written: money as `numeric(14,2)`; the retired app used a 1% gross-up; payslip PDFs stay outside the app. Screen design waits until payroll is actually in scope.

### Compliance, calendars, notices

The vault names these three and does not specify screens or tables. Specify them from a source at the time. Do not draft them from the retired app.

## Will not build unless this plan is changed

- Learning, benefits, and performance reviews.
- A mail sender. Gmail stays read, label, and draft.
- Hiring, firing, or leave approval by the agent.
- A multi-agent framework, an orchestrator, or a vector store. Attendance's three roles stay one session, then the Phase 3 cloud attendance jobs.
- DocuSign envelope creation or voiding. When DocuSign is connected, `hr-renewals` reconciles and a person approves any reminder. Issuance stays a human flow.
- A deletion schedule for attendance or medical files, until a retention period is written down.
- Any use of the red `hr` vault.

## Working order

1. Settle the sign-in decisions. Build Phase 1.
2. Dashboard presentation. It does not block the Zoom forwarder.
3. Zoom forwarder.
4. Phase 3 cloud attendance jobs (morning, evening, day report, checkout DM) — armed; keep PLAN and vault in sync when schedules change.
5. Secrets screen, whenever the key exists. It does not wait on Zoom and it does not block Zoom.
6. Recruitment, then payroll, then compliance, calendars, and notices, each only when a person asks and the missing detail is supplied.

Commit and push only when a person asks. `develop` can be created from the first commit on `master`. Day-to-day work lands on `develop`. `AGENTS.md` names `main` as the protected GitHub default. That protection is not recorded in the vault, and this repo has no commits to confirm it.
