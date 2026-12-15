# HR Agent System

The system of record is the dashboard in `dashboard/`. Cloud attendance jobs write attendance and send the 22:20 day report without the laptop. Session skills remain the procedure reference; an armed session must not also write attendance or send that report. This document is the design for both, and for the line where they meet.

The July 2026 assessment of the retired Next.js app is [AUDIT.md](AUDIT.md). That app is retired. Its schema is not in this repo. Do not build from it.

Operational knowledge lives in Pix Vault slug `operational-hr-vault`. The red `hr` vault is local-only and out of bounds. Notes hold names, times, decisions, and paths. They do not hold national IDs, bank details, salaries, medical notes, or secrets.

`hr-agent-handoff` still says Neon has no tables, the directory is empty, and the next cloud job is a noon check. Those three claims are stale. `2026-12-07` records migration `001_hr_first_slice` applied. `2026-12-08` adds the two employees. Phase 2 Zoom forwarder and Phase 3 cloud attendance jobs are armed (see PLAN Phase 3). Read the handoff for standing rules. Do not follow its "next session, in order" list, do not recreate the schema, and do not arm a noon schedule.

## Current state

| Piece | State |
|---|---|
| Neon `hr-manager` (`long-smoke-54327254`, `aws-eu-west-2`) | Migrations `001_hr_first_slice` and `002_dashboard_signers` applied. Role `hr_app` is `nologin` and has no delete grant. |
| `employees` | Two active rows, both role `EMPLOYEE`, start date and manager empty. Ammar Hanif (Slack `U02RCD68GPJ`, id 1). Syed Bilal Rashid (Slack `U09CK74P961`, id 2). |
| Attendance, leave, contracts, secrets, audit | Tables exist. No attendance rows from the setup. No encryption key. No secret values. |
| `dashboard/` | Next.js app. Auth.js email and password. Home nav lists directory, attendance, leave requests, file leave, leave moves, leave balances, the contract queue, the audit log, and CSV attendance export. |
| Agent runtime | Six procedure files for session work. Attendance write and day report are cloud jobs (Cursor Automations). Schedules are not in git. |
| Connectors on this project | Slack, Gmail, Drive, Neon, Pix Vault. DocuSign is not connected. The Slack connector is user `U0BE15JE5L5`, `hr@pixelette.tech`. That identity is the HR mailbox. It is not Ammar's employee row (`U02RCD68GPJ`). |
| Cloud Agent check (9 Dec 2026) | Slack, Gmail, and Neon were checked from a cloud run. Those connections are separate from the ones on this machine. |
| Zoom | Standing meeting `88681417651`. Join/leave webhook → `POST /api/zoom` → `zoom_participant_events`. Google Meet is retired. |
| Cloud attendance jobs | Morning (13:05/13:15), evening (22:15), day report (22:20), checkout DM (22:25), weekdays. Slack `#remote-attendance` wins over Zoom for check-in, breaks, and checkout. |
| Git | `origin` is `https://github.com/pixelette-technologies/hr-ai-agent.git`. Day-to-day on `develop`. `main` is the protected default. |
| `TASK.md` | Phase 1 and dashboard presentation tasks. |

## Two planes

The dashboard owns the records and the human decisions. The agent reads Slack, Gmail, Drive, and Zoom, then writes facts. They meet only in Postgres.

```mermaid
flowchart LR
  subgraph record ["Dashboard — system of record"]
    UI["Sign-in, directory, attendance, leave, contracts, audit"]
  end
  subgraph data ["Neon hr-manager"]
    DB["First-slice tables"]
  end
  subgraph agent ["Agent"]
    Skills["skills/ procedures"]
    Fwd["Zoom forwarder delivers events"]
    Auto["Cloud attendance jobs"]
  end
  subgraph sources ["Sources"]
    Slack["Slack"]
    Gmail["Gmail drafts only"]
    Drive["Drive"]
    Zoom["Zoom"]
    Vault["operational-hr-vault"]
  end
  UI --> DB
  Skills --> DB
  Fwd --> Auto
  Auto --> DB
  Skills --> sources
  Auto --> Slack
  Fwd --> Zoom
```

The agent does not approve leave, hire, reject, issue a contract, or insert an employee. The dashboard screens do not watch Zoom, send Slack, or send email. The deployed app exposes `POST /api/zoom`, which only stores join and leave events.

## Repository

| Path | Role |
|---|---|
| `dashboard/` | The Next.js app. Vercel, when connected, deploys this directory only (Root Directory `dashboard`). |
| `db/migrations/001_hr_first_slice.sql` | The schema. Applied to Neon. Further schema changes are new committed migrations. `db push` is not the path. |
| `db/attendance-writes.sql` | The statement shapes the attendance writer uses. Not a migration. |
| `skills/*/SKILL.md` | The agent procedures. |
| `VAULT.md` | How to read and write the operational vault. |
| `AUDIT.md` | Historical audit of the retired app. |

The app uses Neon directly. It does not read the SQL files at deploy time. Database files stay outside `dashboard/`.

The app is Next.js. Sign-in is email and password through Auth.js, with no public sign-up. `hr@pixelette.tech` and `admin@pixelette.tech` can reset a forgotten password.

## Data

Database `hr-manager` on the default branch. Child rows use `ON DELETE RESTRICT`. Deleting a person must not remove attendance, leave, or audit history. A person is removed by setting `employees.deleted_at`.

`hr_app` may insert and select on `attendance_corrections` and `audit_log`, and may not update or delete them. It may select, insert, and update the other tables below, and may not delete them. It may read `attendance_day_summary`.

Closed sets are database checks. The app must not invent a status, role, leave type, or source outside them.

### `employees`

Name, work email, Slack user id, one `role` column, manager, start date, status (`active` or `left`), `deleted_at`. The role check allows `ADMIN`, `HR`, `CEO`, `MANAGER`, `EMPLOYEE`. Work email and Slack user id are unique among rows that are not soft-deleted.

`status` and `deleted_at` are independent. `left` keeps the person on the working list. `deleted_at` removes them from that list and keeps the row. The attendance writer and the active headcount use `status = 'active'` and `deleted_at is null` together.

The attendance writer matches a person on `slack_user_id`. There is no Zoom user id column. Decision 8 is answered for now: a Zoom display name matches `full_name` when its words are a contiguous slice of that name, ignoring case and extra spaces. Exactly one active row with a Slack id is a match. Zero matches or two matches mean no database write and no absent mark. The person is named in the session note and in the daily report under "not in the directory". Do not store the connector identity `U0BE15JE5L5` on Ammar's row. His employee Slack id is `U02RCD68GPJ`. The meeting-watch skill text still pairs him with `hr@pixelette.tech`. That address is the connector.

### `employee_secrets`

Optional national ID and bank details, one row per employee. A present value must already match `v1:`. The algorithm is AES-256-GCM with a fresh IV, an auth tag, and the `v1:` prefix. The key lives in an environment variable or a KMS. It is not in the vault, git, or chat. Decrypt fails closed: a missing key, a bad tag, or a non-versioned value throws. Plaintext is never logged. No key has been chosen, so this table has no screen yet.

### `attendance_records`

One current row per employee per date. Check-in, check-out, net hours (`numeric(4,2)`, 0–24, or null), source (`SLACK` or `ZOOM`), an ASCII note, and exactly one status:

`Present`, `Late`, `Early Departure`, `Approved Leave`, `Sick Leave (Verified)`, `Sick Leave (Pending Medical Certificate)`, `Casual Leave`, `Absent / LWOP`, `Unauthorized Absence`, `Pending HR Review`.

A second write upserts that row. A null check-in, check-out, net hours, or note keeps the value already stored. Status is always written. Check-out, when both times are set, must be at or after check-in (`attendance_records_times_check`). Source stays `SLACK` until the Phase 3 attendance automation writes from the Zoom forwarder. The forwarder does not write and does not change `source`. A note may record a live Zoom read time. If check-in is missing, net hours stay null and the status is `Pending HR Review`.

`attendance_day_summary` counts each status for dates that already have attendance rows. A date with no rows returns no summary row. The view does not emit zeros. The report and the register say the counts are zero when the view returns nothing. Active headcount is a separate query.

### `attendance_breaks`

Child of the day's record. Start, optional end, ASCII note. No uniqueness key. `hr_app` cannot delete a break. `db/attendance-writes.sql` inserts one only when that start is not already stored. The meeting-watch procedure says not to delete breaks.

### `attendance_corrections`

Append-only. A fix inserts a correction (field, previous value, new value, ASCII reason, actor) and then upserts the current attendance row. History is not overwritten.

### `leave_requests`

Type `sick`, `casual`, `emergency`, `other`, `annual`, or `paternity`. Date range. Status `pending_manager`, `pending_hr`, `approved`, `rejected`, or `cancelled`. `manager_id` may be null. The check allows any of those statuses from any previous value. It does not require manager-then-HR. Manager note and HR note. The written rule, from the handoff and `hr-inbox`, is still manager then HR, and email never approves. `hr@pixelette.tech` and `admin@pixelette.tech` may file a request. The HR agent does not. Those two accounts may approve, reject, and cancel, and they may take the manager step when `manager_id` is null. When a manager is set, that step stays with the manager. An `EMPLOYEE` session cannot approve. Approving `sick`, `casual`, `annual`, or `paternity` deducts Mon–Fri days in the date range from the matching `leave_balances` column when the balance is sufficient; otherwise approve fails. `emergency` and `other` do not deduct. The app enforces this path. The database will not.

### `leave_balances`

Annual, casual, sick/medical, and paternity working-day balances (defaults 14 / 10 / 8 / 5), plus a probation flag and `balance_year` for the yearly reset. Pixelette policy: Jan 1 resets casual/sick/paternity to defaults; annual becomes `14 + least(unused, 3)`. Festival holidays are out of scope. Setting `probation` does not change day counts. Directory create seeds a balance row. `reset_leave_balances_for_year(year)` (migration `009`) is idempotent. A person edits the numbers on the dashboard.

### `audit_log`

Append-only. Actions: `view`, `decrypt`, `export`, `write`. Actor, entity, ASCII detail. Detail never contains a national ID, bank detail, or salary.

### `contract_requests`

Subject, optional employee, status `open`, `sent`, `completed`, or `voided`, a Drive link, and `closed_at`. The agent writes the Drive link back. Open rows stay visible. When a person sets status to `completed` or `voided`, set `closed_at`. While status is `open` or `sent`, leave `closed_at` null.

## Dashboard

The dashboard is where a person reads the rows and takes the actions the agent is not allowed to take. Email never approves leave. Screening never hires or rejects. A contract is issued by a person.

Until a framework is chosen, these are the surfaces, each one backed by a table that already exists:

| Surface | What a person does there |
|---|---|
| Sign-in | Email and password through Auth.js. Identifies the actor for the audit log and for the role check. No public sign-up. |
| Directory | Working list is `deleted_at is null`, both `active` and `left`. Create and edit a person. Soft-delete sets `deleted_at` and drops the row off that list. The agent will not insert employees. Both current rows still need a start date and a manager once a person sets them. |
| Attendance register | One day: times, net hours, source, note, breaks, one status, and the day summary. A day with no attendance rows has no summary row. The screen shows zero counts. Check-out cannot be before check-in. |
| Review and correction | Resolve `Pending HR Review`. A change writes `attendance_corrections` first, then updates the current row, then writes `audit_log`. A second pass does not insert a duplicate break. |
| Leave queue | List requests. `hr@pixelette.tech` and `admin@pixelette.tech` may file one. The path is manager, then HR. Both accounts may approve, reject, and cancel, and both may act when `manager_id` is null. Notes stay on the request. Email does not approve. |
| Leave balances | Show and edit annual, casual, sick/medical, and paternity days, plus the probation flag. Ticking probation does not rewrite the day counts. The screen does not present those numbers as signed-off policy. |
| Contract queue | List requests, especially those still `open`. Show the Drive link. A person changes status. `completed` and `voided` set `closed_at`. The agent does not create or void an envelope. |
| Audit log | Read-only list of `view`, `decrypt`, `export`, and `write`. |
| Attendance export | A CSV of the register for a start date through an end date. One export inserts one `audit_log` row with action `export`. |

National ID and bank details get a screen only after a human chooses the key. That screen stores ciphertext and writes a `decrypt` audit row when a value is opened. It has no plaintext field that skips encryption.

### Who can sign in

`hr@pixelette.tech` signs in as `HR`. `admin@pixelette.tech` signs in as `ADMIN`. Both may change the directory, correct attendance, and edit leave balances. Neither account needs an `employees` row.

`employees.role` is one column. The two stored people are both `EMPLOYEE`. Rana Asif and Gulnaz Akhtar receive the daily report and are not employee rows. Ammar Hanif is the operator in the attendance procedure and is stored as `EMPLOYEE`. The Slack connector `U0BE15JE5L5` is not his employee row. Neither Ammar nor Bilal has a dashboard login. Do not copy a sign-in role onto an employee row.

Sign-in identities and the attendance directory are separate lists. The build does not infer `ADMIN`, `HR`, or `CEO` from the two employee rows.

Server-side checks use that role. Hidden buttons are not the control. The actions already named are:

- The written leave path is manager, then HR. Who may reject or cancel, and who acts when `manager_id` is null, stay open. The status check does not enforce the order.
- An authorized operator resolves attendance and changes the directory. The procedure treats attendance overrides, record edits, and PII as high-risk.
- An employee stating their own check-in or sending a leave email is input to the agent. It is not permission to edit the register or approve leave.

There is no row-level security policy in the migration. The app enforces scope in its own queries. `hr_app` can read every row.

### What the dashboard does not contain

Recruitment, payroll, a compliance register, calendars, and notices are named for later. This repo has no tables for them. Learning, benefits, and performance reviews are excluded from the first slice. Document QA and advisory screening stay session or unarmed until a channel is chosen. Inbox hour, CEO DM, leave check, and digest are cloud-armed; they have no first-slice tables. Attendance write and the Slack day report are cloud jobs outside the dashboard app.

## Agent

There is one session model, not a multi-agent runtime. The attendance procedure still describes three roles in order: the meeting monitor, then the leave verifier where both bases are silent, then the reporting role. The monitor only monitors. The verifier only recommends. The reporting role finalizes. If a required step did not run, the status is `Pending HR Review`.

The **armed** attendance writer and 22:20 day-report sender are the cloud jobs (morning, evening, day report, checkout DM). **HR leave balance year reset** runs once a year at 00:00 Asia/Karachi on 1 January (`0 19 31 12 *` UTC) and calls `reset_leave_balances_for_year`. A session must not also write attendance or send that report. `skills/hr-meeting-watch` still has stale lines (session write, session send, “no cloud schedule,” re-arm inbox/CEO); Phase 3 in PLAN and this section win until that skill is edited. Other watchers (inbox hour, CEO DM, leave check, digest) are also cloud-armed; Adnan invoice watcher and screening stay off or session-bound until asked.

### Procedures

| File | Does | Stops before |
|---|---|---|
| `skills/hr-meeting-watch/SKILL.md` | Standing rules for the shift, two bases, and file-before-the-flag. Cloud morning/evening jobs and the day report now own the laptop-free write and report; this skill is the procedure reference, not the only runtime. | Inserting an employee. Treating a failed Zoom read as absence. Finalizing leave. Sending the report to Ammar or posting it in the channel. Deleting a break. |
| `skills/hr-inbox/SKILL.md` | Triages `hr@pixelette.tech`. Labels. Drafts replies. | Sending. Approving leave. Stating a hiring decision. |
| `skills/hr-screen/SKILL.md` | Writes an advisory CV report in the session: sub-scores, a recommendation, interview questions. `isAiGenerated=false`. | Advancing or rejecting a candidate. The ATS it describes is not built. |
| `skills/hr-renewals/SKILL.md` | Would reconcile envelopes, Drive copies, and the roster. | Running that reconciliation: DocuSign is not connected. Creating or voiding an envelope. |
| `skills/hr-doc-qa/SKILL.md` | Flags a wrong person, a duplicate file, or a non-standard template. | Renaming, moving, or deleting a file. |
| `skills/hr-digest/SKILL.md` | Compiles a briefing from the vault, the inbox, and DocuSign when that connection exists. | Acting unless a person approves one listed item. |

Some procedures still name the retired app (`hr-dashboard/src/lib/...`) and a local vault under `C:\Users\A M M A R\Brain\HR Vault\`. Those paths are not this system. This session uses `operational-hr-vault`, Neon `hr-manager`, and the tables in `db/`. The meeting-watch frontmatter still says Google Meet. The body says Meet is retired. Follow the body.

Inbox hour, CEO DM watch, leave check, and digest are cloud-armed. The Adnan invoice watcher stays off until asked. If Gmail fails, the skill falls back to Chrome on this machine. That fallback cannot run in a cloud job. When the file-before-the-flag check cannot run, the status is `Pending HR Review`.

### Attendance watch

The shift is 12:00–23:00 Asia/Karachi. The workday closes at 22:00. The net target is 8 hours after breaks. Watchers stay quiet outside the shift window.

Two bases, in order: the channel, then Zoom. **Slack wins** over Zoom for check-in, breaks, and checkout. Cloud jobs (not a 15-minute loop): **morning attendance** at 13:05 and 13:15 (check-in; Slack then Zoom fallback); **leave check** at 13:20; **evening attendance** at 22:15 (breaks and checkout; Slack then Zoom fallback); **day report** at 22:20; **checkout DM** at 22:25; **leave balance year reset** at 00:00 Asia/Karachi on 1 January (`0 19 31 12 *` UTC). Cron expressions are UTC in Automations.

Breaks come from `#remote-attendance`: `Break` / `Back` (any case), including `Back at HH:MM` and `Back N mint/min/mins/minutes ago`. Zoom leave/rejoin is fallback only. Morning may call `apply_zoom_attendance` for Zoom-only check-in; that function can also insert Zoom breaks early — evening Slack still wins when Slack evidence exists. On time is check-in at or before 13:05 Asia/Karachi every day, including Friday. Later is `Late`. `Early Departure` only once 22:00 has passed and checkout is before 22:00. When both late and early apply, status is `Early Departure` and the note says `late check-in`. A `#remote-attendance` checkout post updates the date named in the post. “Yesterday” is the previous Pakistan date. A post with no clock time is not stored. The stated time replaces a Zoom checkout. `apply_channel_checkout` writes a correction first, so a later Zoom pass leaves that row alone. A stated time before 22:00 is `Early Departure`. Checkout DM chases missing checkout and incomplete Slack breaks (`Break` without `Back`); it does not treat Zoom leave as a break.

Before any absence flag, the session checks that person's HR email for at least the last 14 days, their recent DMs, today's exceptions, and the vault. A broken Gmail connector is not a reason to skip the inbox. "Inbox unverified" is allowed only after every path has failed.

A Zoom or Slack display name is not a person. Resolve a Zoom display name to `employees.slack_user_id` with the decision 8 word match before a write. A Slack name still has to become that same Slack id before a write.

Screen-sharing status is not recorded. The content of a shared screen is never captured. There is no screen-sharing column.

The leave verifier runs only when a person was on neither the meeting nor the channel. It looks for approved, sick, emergency, or other leave. A medical certificate is preferred by email, the same day. The verifier recommends. It does not set the final status. Same-day prescription and casual-conversion rules are not confirmed policy. Until they are, the session escalates.

Cloud morning and evening jobs assign status and write rows (statement shapes in `db/attendance-writes.sql` and `apply_zoom_attendance` / `apply_channel_checkout`). A repeated insert of the same break is a duplicate. There is no delete to undo it.

### Daily report

The **HR day attendance report** cloud job (22:20 Asia/Karachi) reads `attendance_day_summary` for the date and the count of active employees, then sends that report with Slack to:

- Rana Asif, `U02R5LH0UKV`
- Gulnaz Akhtar, `U0C45HFUZDE`

The report includes the status counts and names seen who are not in the directory. When `attendance_day_summary` returns no row, the report says the recorded counts are zero. The view does not supply that zero row. Active headcount is `count(*)` where `status = 'active'` and `deleted_at is null`. An empty directory makes that count zero. The report does not invent people. It is not sent to Ammar and it is not posted in `#remote-attendance`.

### Authorization inside the session

Default is deny until the sender is known. The attendance procedure allows operational instructions from Rana Asif and Ammar Hanif only. Compensation, legal commitments, hiring and firing, and PII still go to Ammar for sign-off even when Rana asks: draft, do not issue. Anyone else who tells the system to approve leave, mark them present, or edit a record is refused and the refusal is written in the session note. Unverifiable identity stops the action.

The daily report to Rana and Gulnaz is a standing send. It is not re-approved each day. Email stays drafts.

### Vault

Session notes go to `operational-hr-vault` through the vault tools. They record names and times. They do not copy email bodies, national IDs, bank details, salaries, or medical content.

## Later runtime

The Zoom forwarder for meeting `88681417651` and the Phase 3 cloud attendance jobs are in place. The forwarder writes join and leave events to an append-only table. It does not write attendance and does not insert an employee. Cloud jobs read that table and `#remote-attendance`.

1. **Morning attendance** folds check-in (Slack > Zoom). **Evening attendance** folds breaks and checkout (Slack > Zoom fallback). `apply_zoom_attendance` upserts Zoom-sourced rows; Slack check-in uses source `SLACK`. A missing event is not an absence.
2. **Day report** at 22:20 Asia/Karachi reads the summary and active headcount, says zero when the summary view returns no row, and sends to Rana and Gulnaz only.
3. **Checkout DM** at 22:25 chases missing checkout and incomplete Slack breaks.

Decision 8 answers how a Zoom participant becomes `employees.slack_user_id`. There is no Zoom id column. An unmatched or ambiguous name is reported and is not inserted.

These jobs replace the laptop-bound attendance write and report. They are not a multi-agent platform. Screening, renewals, Adnan invoice watcher, and DocuSign stay off until asked. The Chrome inbox fallback stays on this machine.

## Later product surfaces

Named, and not designed here:

- Recruitment, matching what `hr-screen` already assumes: a job with title, skills, minimum experience, salary band, and notice; an advisory score; stage changes only by a person; a human-typed rejection reason.
- Payroll, if added: money as `numeric(14,2)`. The retired app used a 1% gross-up. Payslip PDFs stay outside the app.
- Compliance, calendars, and notices. No screens and no tables are specified.

## Out of this design

Learning, benefits, and performance reviews. An in-app mail sender. An agent that hires, fires, or approves leave. A multi-agent framework. Reading or writing the red `hr` vault.
