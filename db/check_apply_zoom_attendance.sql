-- Rolled-back checks for apply_zoom_attendance.
-- Run against Neon hr-manager. Both blocks end with a rollback sentinel so
-- apply side effects from the live-date call and the fixture never persist.

do $check$
declare
  v_action text;
  v_record_id bigint;
  v_check_in timestamptz;
  v_check_out timestamptz;
  v_status text;
  v_source text;
  v_breaks integer;
  v_audit_before integer;
  v_audit_after integer;
  v_updated_before timestamptz;
  v_updated_after timestamptz;
begin
  select ar.check_in, ar.check_out, ar.status, ar.source, ar.updated_at, ar.id
    into v_check_in, v_check_out, v_status, v_source, v_updated_before, v_record_id
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where ar.work_date = date '2026-12-10'
    and e.slack_user_id = 'U09CK74P961';

  if v_record_id is null then
    raise exception 'missing Bilal attendance row for 2026-12-10';
  end if;

  if v_status is distinct from 'Present'
     or v_source is distinct from 'ZOOM'
     or v_check_in is distinct from (timestamp '2026-12-10 13:00:00' at time zone 'Asia/Karachi') then
    raise exception 'Bilal 2026-12-10 row is not Present/ZOOM/13:00';
  end if;

  -- Checkout may fill later from a leave after the 16:30 cutoff. Test-window
  -- events at or before 16:29 must not create breaks.
  select count(*)::integer into v_breaks
  from attendance_breaks b
  where b.attendance_record_id = v_record_id
    and b.started_at < (timestamp '2026-12-10 16:30:00' at time zone 'Asia/Karachi');

  if v_breaks <> 0 then
    raise exception 'Bilal 2026-12-10 must not have breaks from test events';
  end if;

  select count(*)::integer into v_audit_before
  from audit_log
  where entity_type = 'attendance_records'
    and entity_id = v_record_id::text
    and actor = 'zoom-attendance';

  -- The function walks every participant for the date. Roll back afterward.
  select out_action into v_action
  from apply_zoom_attendance(date '2026-12-10')
  where out_slack_user_id = 'U09CK74P961';

  if v_action is distinct from 'unchanged' then
    raise exception 'second apply should be unchanged, got %', v_action;
  end if;

  select ar.updated_at into v_updated_after
  from attendance_records ar
  where ar.id = v_record_id;

  if v_updated_after is distinct from v_updated_before then
    raise exception 'unchanged apply must not bump updated_at';
  end if;

  select count(*)::integer into v_audit_after
  from audit_log
  where entity_type = 'attendance_records'
    and entity_id = v_record_id::text
    and actor = 'zoom-attendance';

  if v_audit_after <> v_audit_before then
    raise exception 'unchanged apply must not append audit';
  end if;

  raise exception 'check ok — rolling back';
exception
  when raise_exception then
    if SQLERRM = 'check ok — rolling back' then
      null;
    else
      raise;
    end if;
end;
$check$;

-- Synthetic person: Present from join/leave, break once, SLACK protected, correction protected.
do $fixture$
declare
  v_emp_id bigint;
  v_slack text := 'U_TEST_ZOOM_APPLY';
  v_day date := date '2026-12-11';
  v_record_id bigint;
  v_action text;
  v_breaks integer;
  v_net numeric(4, 2);
begin
  insert into employees (
    full_name, work_email, slack_user_id, role, status
  ) values (
    'Zoom Apply Fixture',
    'zoom-apply-fixture@example.com',
    v_slack,
    'EMPLOYEE',
    'active'
  )
  returning id into v_emp_id;

  insert into zoom_participant_events (
    meeting_id, event_kind, display_name, occurred_at,
    slack_user_id, match_label, zoom_request_id
  ) values
    (
      '88681417651', 'joined', 'Zoom Apply Fixture',
      timestamp '2026-12-11 13:00:00' at time zone 'Asia/Karachi',
      v_slack, 'matched', 'fixture-join-1'
    ),
    (
      '88681417651', 'left', 'Zoom Apply Fixture',
      timestamp '2026-12-11 15:00:00' at time zone 'Asia/Karachi',
      v_slack, 'matched', 'fixture-left-1'
    ),
    (
      '88681417651', 'joined', 'Zoom Apply Fixture',
      timestamp '2026-12-11 15:30:00' at time zone 'Asia/Karachi',
      v_slack, 'matched', 'fixture-join-2'
    ),
    (
      '88681417651', 'left', 'Zoom Apply Fixture',
      timestamp '2026-12-11 22:00:00' at time zone 'Asia/Karachi',
      v_slack, 'matched', 'fixture-left-2'
    );

  select out_action, out_attendance_record_id
    into v_action, v_record_id
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_action is distinct from 'upserted' then
    raise exception 'fixture first apply expected upserted, got %', v_action;
  end if;

  select net_hours into v_net
  from attendance_records
  where id = v_record_id;

  -- 13:00-22:00 minus 30m break = 8.50
  if v_net is distinct from 8.50 then
    raise exception 'fixture net_hours expected 8.50, got %', v_net;
  end if;

  select count(*)::integer into v_breaks
  from attendance_breaks
  where attendance_record_id = v_record_id;

  if v_breaks <> 1 then
    raise exception 'fixture expected one break, got %', v_breaks;
  end if;

  select out_action into v_action
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_action is distinct from 'unchanged' then
    raise exception 'fixture second apply expected unchanged, got %', v_action;
  end if;

  select count(*)::integer into v_breaks
  from attendance_breaks
  where attendance_record_id = v_record_id;

  if v_breaks <> 1 then
    raise exception 'fixture second apply duplicated breaks';
  end if;

  update attendance_records
  set source = 'SLACK'
  where id = v_record_id;

  select out_action into v_action
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_action is distinct from 'skipped_slack' then
    raise exception 'fixture expected skipped_slack, got %', v_action;
  end if;

  update attendance_records
  set source = 'ZOOM'
  where id = v_record_id;

  insert into attendance_corrections (
    attendance_record_id, employee_id, field_name,
    previous_value, new_value, reason, corrected_by
  ) values (
    v_record_id, v_emp_id, 'status',
    'Present', 'Present', 'fixture lock', 'test'
  );

  select out_action into v_action
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_action is distinct from 'skipped_correction' then
    raise exception 'fixture expected skipped_correction, got %', v_action;
  end if;

  -- Fresh Slack-owned day: conflict path must not overwrite SLACK.
  delete from attendance_corrections where attendance_record_id = v_record_id;
  delete from attendance_breaks where attendance_record_id = v_record_id;
  delete from attendance_records where id = v_record_id;

  insert into attendance_records (
    employee_id, work_date, check_in, check_out, net_hours, source, note, status
  ) values (
    v_emp_id, v_day,
    timestamp '2026-12-11 13:05:00' at time zone 'Asia/Karachi',
    null, null, 'SLACK', 'session write', 'Present'
  );

  select out_action into v_action
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_action is distinct from 'skipped_slack' then
    raise exception 'preexisting SLACK row expected skipped_slack, got %', v_action;
  end if;

  if exists (
    select 1 from attendance_records
    where employee_id = v_emp_id and work_date = v_day and source = 'ZOOM'
  ) then
    raise exception 'apply must not overwrite a preexisting SLACK row';
  end if;

  raise exception 'fixture ok — rolling back';
exception
  when raise_exception then
    if SQLERRM = 'fixture ok — rolling back' then
      null;
    else
      raise;
    end if;
end;
$fixture$;
