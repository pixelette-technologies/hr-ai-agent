-- Sign-in accounts for the dashboard. Separate from employees.
-- The two emails are the sign-in decision. No public sign-up.
-- hr_app can insert and update a password hash. It cannot delete a signer.

create table dashboard_signers (
  id bigint generated always as identity primary key,
  email text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dashboard_signers_email_check check (
    lower(email) in ('hr@pixelette.tech', 'admin@pixelette.tech')
  ),
  constraint dashboard_signers_password_hash_check check (length(password_hash) > 0)
);

create unique index dashboard_signers_email_uidx
  on dashboard_signers (lower(email));

comment on table dashboard_signers is
  'Dashboard sign-in only. Not an employees row. Password resets update the hash and do not send mail.';

grant select, insert, update on dashboard_signers to hr_app;

grant usage, select on sequence dashboard_signers_id_seq to hr_app;

revoke delete on dashboard_signers from hr_app;

insert into schema_migrations (version) values ('002_dashboard_signers');
