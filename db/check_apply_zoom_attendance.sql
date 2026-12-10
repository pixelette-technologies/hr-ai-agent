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
  v_shift_end timestamptz := (timestamp '2026-12-10 22:00:00' at time zone 'Asia/Karachi');
  v_expected text;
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

  if v_source is distinct from 'ZOOM'
     or v_check_in is distinct from (timestamp '2026-12-10 13:00:00' at time zone 'Asia/Karachi') then
    raise exception 'Bilal 2026-12-10 row is not ZOOM with check-in 13:00';
  end if;

  -- On time at 13:00. Early only after 22:00 when checkout is earlier.
  v_expected := 'Present';
  if v_check_out is not null
     and v_check_out < v_shift_end
     and (
       date '2026-12-10' < (timezone('Asia/Karachi', now()))::date
       or now() >= v_shift_end
     ) then
    v_expected := 'Early Departure';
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

  -- The function walks every participant for the date. Roll back afterward.
  perform apply_zoom_attendance(date '2026-12-10');

  select ar.check_in, ar.status, ar.source
    into v_check_in, v_status, v_source
  from attendance_records ar
  where ar.id = v_record_id;

  if v_source is distinct from 'ZOOM'
     or v_check_in is distinct from (timestamp '2026-12-10 13:00:00' at time zone 'Asia/Karachi')
     or v_status is distinct from v_expected then
    raise exception 'Bilal 2026-12-10 after apply expected % / 13:00 / ZOOM, got %', v_expected, v_status;
  end if;

  select count(*)::integer into v_breaks
  from attendance_breaks b
  where b.attendance_record_id = v_record_id
    and b.started_at < (timestamp '2026-12-10 16:30:00' at time zone 'Asia/Karachi');

  if v_breaks <> 0 then
    raise exception 'Bilal 2026-12-10 must not have breaks from test events';
  end if;

  select ar.updated_at into v_updated_before
  from attendance_records ar
  where ar.id = v_record_id;

  select count(*)::integer into v_audit_before
  from audit_log
  where entity_type = 'attendance_records'
    and entity_id = v_record_id::text
    and actor = 'zoom-attendance';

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
  v_status text;
  v_note text;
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

  -- 13:00-22:00 minus 30m break = 8.50. 2026-12-11 is a Friday and uses the same 13:05 line.
  if v_net is distinct from 8.50 then
    raise exception 'fixture net_hours expected 8.50, got %', v_net;
  end if;

  select status into v_status
  from attendance_records
  where id = v_record_id;

  if v_status is distinct from 'Present' then
    raise exception 'fixture status expected Present, got %', v_status;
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

-- Grace and early departure. Friday uses the same 13:05 line. Dates stay valid after 2026:
-- checkout at 22:00 is not early; a future open day is not early yet.
do $status$
declare
  v_action text;
  v_record_id bigint;
  v_status text;
  v_note text;
  v_open date := (timezone('Asia/Karachi', now()))::date + 2;
begin
  if extract(isodow from v_open) = 5 then
    v_open := v_open + 1;
  end if;

  insert into employees (full_name, work_email, slack_user_id, role, status)
  values
    ('Grace Ontime', 'grace-ontime@example.com', 'U_TEST_GRACE_ONTIME', 'EMPLOYEE', 'active'),
    ('Grace Late', 'grace-late@example.com', 'U_TEST_GRACE_LATE', 'EMPLOYEE', 'active'),
    ('Friday Ontime', 'friday-ontime@example.com', 'U_TEST_FRI_ONTIME', 'EMPLOYEE', 'active'),
    ('Friday Late', 'friday-late@example.com', 'U_TEST_FRI_LATE', 'EMPLOYEE', 'active'),
    ('Early Only', 'early-only@example.com', 'U_TEST_EARLY_ONLY', 'EMPLOYEE', 'active'),
    ('Early And Late', 'early-and-late@example.com', 'U_TEST_EARLY_LATE', 'EMPLOYEE', 'active'),
    ('Open Shift', 'open-shift@example.com', 'U_TEST_OPEN_SHIFT', 'EMPLOYEE', 'active');

  insert into zoom_participant_events (
    meeting_id, event_kind, display_name, occurred_at,
    slack_user_id, match_label, zoom_request_id
  ) values
    ('88681417651', 'joined', 'Grace Ontime',
      timestamp '2026-12-14 13:05:00' at time zone 'Asia/Karachi',
      'U_TEST_GRACE_ONTIME', 'matched', 'grace-ontime-join'),
    ('88681417651', 'left', 'Grace Ontime',
      timestamp '2026-12-14 22:00:00' at time zone 'Asia/Karachi',
      'U_TEST_GRACE_ONTIME', 'matched', 'grace-ontime-left'),
    ('88681417651', 'joined', 'Grace Late',
      timestamp '2026-12-14 13:06:00' at time zone 'Asia/Karachi',
      'U_TEST_GRACE_LATE', 'matched', 'grace-late-join'),
    ('88681417651', 'left', 'Grace Late',
      timestamp '2026-12-14 22:00:00' at time zone 'Asia/Karachi',
      'U_TEST_GRACE_LATE', 'matched', 'grace-late-left'),
    ('88681417651', 'joined', 'Friday Ontime',
      timestamp '2026-12-18 13:05:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_ONTIME', 'matched', 'fri-ontime-join'),
    ('88681417651', 'left', 'Friday Ontime',
      timestamp '2026-12-18 13:20:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_ONTIME', 'matched', 'fri-ontime-left'),
    ('88681417651', 'joined', 'Friday Ontime',
      timestamp '2026-12-18 14:16:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_ONTIME', 'matched', 'fri-ontime-back'),
    ('88681417651', 'left', 'Friday Ontime',
      timestamp '2026-12-18 22:00:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_ONTIME', 'matched', 'fri-ontime-end'),
    ('88681417651', 'joined', 'Friday Late',
      timestamp '2026-12-18 13:06:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_LATE', 'matched', 'fri-late-join'),
    ('88681417651', 'left', 'Friday Late',
      timestamp '2026-12-18 22:00:00' at time zone 'Asia/Karachi',
      'U_TEST_FRI_LATE', 'matched', 'fri-late-left'),
    ('88681417651', 'joined', 'Early Only',
      timestamp '2026-12-09 13:00:00' at time zone 'Asia/Karachi',
      'U_TEST_EARLY_ONLY', 'matched', 'early-only-join'),
    ('88681417651', 'left', 'Early Only',
      timestamp '2026-12-09 21:59:00' at time zone 'Asia/Karachi',
      'U_TEST_EARLY_ONLY', 'matched', 'early-only-left'),
    ('88681417651', 'joined', 'Early And Late',
      timestamp '2026-12-09 13:06:00' at time zone 'Asia/Karachi',
      'U_TEST_EARLY_LATE', 'matched', 'early-late-join'),
    ('88681417651', 'left', 'Early And Late',
      timestamp '2026-12-09 21:59:00' at time zone 'Asia/Karachi',
      'U_TEST_EARLY_LATE', 'matched', 'early-late-left'),
    ('88681417651', 'joined', 'Open Shift',
      (v_open::timestamp + time '13:00') at time zone 'Asia/Karachi',
      'U_TEST_OPEN_SHIFT', 'matched', 'open-shift-join'),
    ('88681417651', 'left', 'Open Shift',
      (v_open::timestamp + time '21:30') at time zone 'Asia/Karachi',
      'U_TEST_OPEN_SHIFT', 'matched', 'open-shift-left');

  perform apply_zoom_attendance(date '2026-12-14');
  perform apply_zoom_attendance(date '2026-12-18');
  perform apply_zoom_attendance(date '2026-12-09');
  perform apply_zoom_attendance(v_open);

  select ar.status into v_status
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_GRACE_ONTIME' and ar.work_date = date '2026-12-14';
  if v_status is distinct from 'Present' then
    raise exception '13:05 expected Present, got %', v_status;
  end if;

  select ar.status into v_status
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_GRACE_LATE' and ar.work_date = date '2026-12-14';
  if v_status is distinct from 'Late' then
    raise exception '13:06 expected Late, got %', v_status;
  end if;

  select ar.status, ar.note into v_status, v_note
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_FRI_ONTIME' and ar.work_date = date '2026-12-18';
  if v_status is distinct from 'Present' or v_note is not null then
    raise exception 'Friday 13:05 expected Present, got % / %', v_status, v_note;
  end if;

  select b.note into v_note
  from attendance_breaks b
  join attendance_records ar on ar.id = b.attendance_record_id
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_FRI_ONTIME' and ar.work_date = date '2026-12-18';
  if v_note is not null then
    raise exception 'Friday break should have no special note, got %', v_note;
  end if;

  select ar.status, ar.note into v_status, v_note
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_FRI_LATE' and ar.work_date = date '2026-12-18';
  if v_status is distinct from 'Late' or v_note is not null then
    raise exception 'Friday 13:06 expected Late, got % / %', v_status, v_note;
  end if;

  select ar.status, ar.note into v_status, v_note
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_EARLY_ONLY' and ar.work_date = date '2026-12-09';
  if v_status is distinct from 'Early Departure' then
    raise exception '21:59 expected Early Departure, got %', v_status;
  end if;
  if v_note is not null then
    raise exception 'on-time early departure should not note late check-in';
  end if;

  select ar.status, ar.note into v_status, v_note
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_EARLY_LATE' and ar.work_date = date '2026-12-09';
  if v_status is distinct from 'Early Departure' or v_note is distinct from 'late check-in' then
    raise exception 'late early-departure expected Early Departure / late check-in, got % / %', v_status, v_note;
  end if;

  select ar.status into v_status
  from attendance_records ar
  join employees e on e.id = ar.employee_id
  where e.slack_user_id = 'U_TEST_OPEN_SHIFT' and ar.work_date = v_open;
  if v_status is distinct from 'Present' then
    raise exception 'open shift leave before 22:00 expected Present, got %', v_status;
  end if;

  select out_action into v_action
  from apply_zoom_attendance(date '2026-12-14')
  where out_slack_user_id = 'U_TEST_GRACE_LATE';
  if v_action is distinct from 'unchanged' then
    raise exception 'late row second apply expected unchanged, got %', v_action;
  end if;

  raise exception 'status ok — rolling back';
exception
  when raise_exception then
    if SQLERRM = 'status ok — rolling back' then
      null;
    else
      raise;
    end if;
end;
$status$;
