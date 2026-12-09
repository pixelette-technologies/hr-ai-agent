-- Attendance write statements for Neon hr-manager.
-- Run one statement at a time, or one transaction, through the Neon connection.
-- Substitute quoted values in the agent. Do not seed employees from a name list.
-- Notes, reasons, and audit detail must be ASCII. Never write a national ID,
-- bank detail, salary, or encryption key. Ciphertext, when a human later stores
-- it, must already be v1: AES-256-GCM. This file is not a migration.

-- Resolve an existing person. No row means do not insert one.
-- select id, full_name, slack_user_id
-- from employees
-- where deleted_at is null
--   and status = 'active'
--   and slack_user_id = '<slack user id>';

-- Current row for one employee and one date. A second write upserts.
-- insert into attendance_records (
--   employee_id, work_date, check_in, check_out, net_hours, source, note, status, updated_at
-- ) values (
--   <employee_id>, date '<YYYY-MM-DD>', <check_in or null>, <check_out or null>,
--   <net_hours or null>, '<SLACK or ZOOM>', '<ascii note or null>', '<one status>', now()
-- )
-- on conflict (employee_id, work_date) do update set
--   check_in = coalesce(excluded.check_in, attendance_records.check_in),
--   check_out = coalesce(excluded.check_out, attendance_records.check_out),
--   net_hours = coalesce(excluded.net_hours, attendance_records.net_hours),
--   source = excluded.source,
--   note = coalesce(excluded.note, attendance_records.note),
--   status = excluded.status,
--   updated_at = now()
-- returning id, status;
-- A null check-in, check-out, net hours, or note keeps the stored value.
-- Status is always sent. Source stays SLACK until the Phase 3 automation.

-- A fix is a new correction row, then the upsert above. Do not update corrections.
-- insert into attendance_corrections (
--   attendance_record_id, employee_id, field_name, previous_value, new_value, reason, corrected_by
-- ) values (
--   <attendance_record_id>, <employee_id>, '<field>', '<previous or null>', '<new or null>',
--   '<ascii reason>', '<actor>'
-- );

-- Breaks hang off the day's record. Insert only when that start is not already stored.
-- insert into attendance_breaks (attendance_record_id, started_at, ended_at, note)
-- select <attendance_record_id>, <started_at>, <ended_at or null>, <ascii note or null>
-- where not exists (
--   select 1 from attendance_breaks
--   where attendance_record_id = <attendance_record_id>
--     and started_at = <started_at>
-- );

-- Every attendance write also appends an audit row.
-- insert into audit_log (actor, action, entity_type, entity_id, detail)
-- values ('<actor>', 'write', 'attendance_records', '<record id>', '<ascii detail>');

-- Daily totals. Active headcount is separate and may be zero.
-- select * from attendance_day_summary where work_date = date '<YYYY-MM-DD>';
-- select count(*)::integer as active_employees
-- from employees
-- where status = 'active' and deleted_at is null;
