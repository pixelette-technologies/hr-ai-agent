-- First slice for Neon project hr-manager (long-smoke-54327254).
-- Tables the attendance writer uses. No employee rows. No encryption key.
-- Deleting a person must not cascade away attendance, leave, or audit rows.
-- Append-only tables get insert and select for hr_app, never update or delete.

create table schema_migrations (
  version text primary key,
  applied_at timestamptz not null default now()
);

insert into schema_migrations (version) values ('001_hr_first_slice');

create table employees (
  id bigint generated always as identity primary key,
  full_name text not null,
  work_email text,
  slack_user_id text,
  role text not null,
  manager_id bigint,
  start_date date,
  status text not null default 'active',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employees_role_check check (
    role in ('ADMIN', 'HR', 'CEO', 'MANAGER', 'EMPLOYEE')
  ),
  constraint employees_status_check check (status in ('active', 'left')),
  constraint employees_manager_id_fkey
    foreign key (manager_id) references employees (id) on delete restrict
);

create unique index employees_work_email_uidx
  on employees (lower(work_email))
  where work_email is not null and deleted_at is null;

create unique index employees_slack_user_id_uidx
  on employees (slack_user_id)
  where slack_user_id is not null and deleted_at is null;

create index employees_manager_id_idx on employees (manager_id);

create index employees_active_idx
  on employees (status)
  where deleted_at is null;

create table employee_secrets (
  id bigint generated always as identity primary key,
  employee_id bigint not null,
  national_id_ciphertext text,
  bank_details_ciphertext text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_secrets_employee_id_key unique (employee_id),
  constraint employee_secrets_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint employee_secrets_national_id_check check (
    national_id_ciphertext is null or national_id_ciphertext ~ '^v1:.+'
  ),
  constraint employee_secrets_bank_details_check check (
    bank_details_ciphertext is null or bank_details_ciphertext ~ '^v1:.+'
  )
);

comment on table employee_secrets is
  'Optional ciphertext only. AES-256-GCM, fresh IV, auth tag, v1: prefix. Key is not stored here.';

create table attendance_records (
  id bigint generated always as identity primary key,
  employee_id bigint not null,
  work_date date not null,
  check_in timestamptz,
  check_out timestamptz,
  net_hours numeric(4, 2),
  source text not null,
  note text,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_records_employee_date_key unique (employee_id, work_date),
  constraint attendance_records_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint attendance_records_source_check check (source in ('SLACK', 'ZOOM')),
  constraint attendance_records_status_check check (
    status in (
      'Present',
      'Late',
      'Early Departure',
      'Approved Leave',
      'Sick Leave (Verified)',
      'Sick Leave (Pending Medical Certificate)',
      'Casual Leave',
      'Absent / LWOP',
      'Unauthorized Absence',
      'Pending HR Review'
    )
  ),
  constraint attendance_records_net_hours_check check (
    net_hours is null or (net_hours >= 0 and net_hours <= 24)
  ),
  constraint attendance_records_note_ascii_check check (
    note is null or note ~ '^[[:ascii:]]*$'
  ),
  constraint attendance_records_times_check check (
    check_out is null or check_in is null or check_out >= check_in
  )
);

create index attendance_records_work_date_idx on attendance_records (work_date);

create table attendance_breaks (
  id bigint generated always as identity primary key,
  attendance_record_id bigint not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  constraint attendance_breaks_record_id_fkey
    foreign key (attendance_record_id) references attendance_records (id) on delete restrict,
  constraint attendance_breaks_times_check check (
    ended_at is null or ended_at >= started_at
  ),
  constraint attendance_breaks_note_ascii_check check (
    note is null or note ~ '^[[:ascii:]]*$'
  )
);

create index attendance_breaks_record_id_idx
  on attendance_breaks (attendance_record_id);

create table attendance_corrections (
  id bigint generated always as identity primary key,
  attendance_record_id bigint not null,
  employee_id bigint not null,
  field_name text not null,
  previous_value text,
  new_value text,
  reason text not null,
  corrected_by text not null,
  created_at timestamptz not null default now(),
  constraint attendance_corrections_record_id_fkey
    foreign key (attendance_record_id) references attendance_records (id) on delete restrict,
  constraint attendance_corrections_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint attendance_corrections_ascii_check check (
    (previous_value is null or previous_value ~ '^[[:ascii:]]*$')
    and (new_value is null or new_value ~ '^[[:ascii:]]*$')
    and reason ~ '^[[:ascii:]]*$'
  )
);

create index attendance_corrections_record_id_idx
  on attendance_corrections (attendance_record_id);

create index attendance_corrections_employee_id_idx
  on attendance_corrections (employee_id);

create table leave_requests (
  id bigint generated always as identity primary key,
  employee_id bigint not null,
  manager_id bigint,
  leave_type text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'pending_manager',
  manager_note text,
  hr_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_requests_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint leave_requests_manager_id_fkey
    foreign key (manager_id) references employees (id) on delete restrict,
  constraint leave_requests_type_check check (
    leave_type in ('sick', 'casual', 'emergency', 'other')
  ),
  constraint leave_requests_status_check check (
    status in (
      'pending_manager',
      'pending_hr',
      'approved',
      'rejected',
      'cancelled'
    )
  ),
  constraint leave_requests_dates_check check (ends_on >= starts_on)
);

create index leave_requests_employee_id_idx on leave_requests (employee_id);

create index leave_requests_manager_id_idx on leave_requests (manager_id);

create index leave_requests_status_idx on leave_requests (status);

create table leave_balances (
  id bigint generated always as identity primary key,
  employee_id bigint not null,
  sick_days numeric(5, 2) not null default 8,
  casual_days numeric(5, 2) not null default 10,
  probation boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint leave_balances_employee_id_key unique (employee_id),
  constraint leave_balances_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint leave_balances_nonnegative_check check (
    sick_days >= 0 and casual_days >= 0
  )
);

comment on table leave_balances is
  'Starting settings, not confirmed policy. Defaults sick 8 and casual 10. Probation starting point, when a human sets it, is sick 2 and casual 1.';

create table audit_log (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id text,
  detail text,
  created_at timestamptz not null default now(),
  constraint audit_log_action_check check (
    action in ('view', 'decrypt', 'export', 'write')
  ),
  constraint audit_log_detail_ascii_check check (
    detail is null or detail ~ '^[[:ascii:]]*$'
  )
);

create index audit_log_created_at_idx on audit_log (created_at);

create index audit_log_entity_idx on audit_log (entity_type, entity_id);

comment on table audit_log is
  'Append-only. Record view, decrypt, export, and attendance writes. Never store national ID, bank, or salary plaintext.';

create table contract_requests (
  id bigint generated always as identity primary key,
  employee_id bigint,
  subject text not null,
  status text not null default 'open',
  drive_link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint contract_requests_employee_id_fkey
    foreign key (employee_id) references employees (id) on delete restrict,
  constraint contract_requests_status_check check (
    status in ('open', 'sent', 'completed', 'voided')
  )
);

create index contract_requests_employee_id_idx
  on contract_requests (employee_id);

create index contract_requests_open_idx
  on contract_requests (created_at)
  where status = 'open';

create view attendance_day_summary as
select
  work_date,
  count(*)::integer as recorded,
  count(*) filter (where status = 'Present')::integer as present,
  count(*) filter (where status = 'Late')::integer as late,
  count(*) filter (where status = 'Early Departure')::integer as early_departure,
  count(*) filter (where status = 'Approved Leave')::integer as approved_leave,
  count(*) filter (where status = 'Sick Leave (Verified)')::integer as sick_leave_verified,
  count(*) filter (where status = 'Sick Leave (Pending Medical Certificate)')::integer as sick_leave_pending,
  count(*) filter (where status = 'Casual Leave')::integer as casual_leave,
  count(*) filter (where status = 'Absent / LWOP')::integer as absent_lwop,
  count(*) filter (where status = 'Unauthorized Absence')::integer as unauthorized_absence,
  count(*) filter (where status = 'Pending HR Review')::integer as pending_hr_review
from attendance_records
group by work_date;

create role hr_app nologin;

grant usage on schema public to hr_app;

grant select, insert, update on
  employees,
  employee_secrets,
  attendance_records,
  attendance_breaks,
  leave_requests,
  leave_balances,
  contract_requests
to hr_app;

grant select, insert on attendance_corrections, audit_log to hr_app;

grant select on attendance_day_summary to hr_app;

grant usage, select on all sequences in schema public to hr_app;

revoke update, delete on attendance_corrections, audit_log from hr_app;

revoke delete on
  employees,
  employee_secrets,
  attendance_records,
  attendance_breaks,
  leave_requests,
  leave_balances,
  contract_requests
from hr_app;
