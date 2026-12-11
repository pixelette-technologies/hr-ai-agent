-- Rolled-back check for apply_channel_checkout.
-- A channel time replaces a Zoom checkout and the Zoom writer then skips the row.

do $channel$
declare
  v_emp_id bigint;
  v_slack text := 'U_TEST_CHANNEL_OUT';
  v_day date := date '2026-12-09';
  v_record_id bigint;
  v_action text;
  v_status text;
  v_out timestamptz;
  v_corrections integer;
  v_zoom text;
begin
  insert into employees (
    full_name, work_email, slack_user_id, role, status
  ) values (
    'Channel Checkout Fixture',
    'channel-checkout-fixture@example.com',
    v_slack,
    'EMPLOYEE',
    'active'
  )
  returning id into v_emp_id;

  insert into attendance_records (
    employee_id, work_date, check_in, check_out, net_hours, source, note, status
  ) values (
    v_emp_id,
    v_day,
    timestamp '2026-12-09 13:00:00' at time zone 'Asia/Karachi',
    timestamp '2026-12-09 21:56:00' at time zone 'Asia/Karachi',
    8.93,
    'ZOOM',
    'zoom leave',
    'Early Departure'
  )
  returning id into v_record_id;

  insert into zoom_participant_events (
    meeting_id, event_kind, display_name, occurred_at,
    slack_user_id, match_label, zoom_request_id
  ) values (
    '88681417651', 'left', 'Channel Checkout Fixture',
    timestamp '2026-12-09 21:56:00' at time zone 'Asia/Karachi',
    v_slack, 'matched', 'channel-out-leave'
  );

  select out_action, out_status
    into v_action, v_status
  from apply_channel_checkout(
    v_slack,
    v_day,
    timestamp '2026-12-09 21:40:00' at time zone 'Asia/Karachi'
  );

  if v_action is distinct from 'updated' or v_status is distinct from 'Early Departure' then
    raise exception '21:40 expected updated / Early Departure, got % / %', v_action, v_status;
  end if;

  select check_out into v_out
  from attendance_records
  where id = v_record_id;

  if v_out is distinct from (timestamp '2026-12-09 21:40:00' at time zone 'Asia/Karachi') then
    raise exception 'checkout was not replaced';
  end if;

  select count(*)::integer into v_corrections
  from attendance_corrections
  where attendance_record_id = v_record_id
    and reason = 'channel checkout';

  if v_corrections < 1 then
    raise exception 'channel checkout correction was not stored';
  end if;

  select out_action into v_zoom
  from apply_zoom_attendance(v_day)
  where out_slack_user_id = v_slack;

  if v_zoom is distinct from 'skipped_correction' then
    raise exception 'zoom writer expected skipped_correction, got %', v_zoom;
  end if;

  select out_action into v_action
  from apply_channel_checkout(
    v_slack,
    v_day,
    timestamp '2026-12-09 21:40:00' at time zone 'Asia/Karachi'
  );

  if v_action is distinct from 'unchanged' then
    raise exception 'same channel time expected unchanged, got %', v_action;
  end if;

  select out_action, out_status
    into v_action, v_status
  from apply_channel_checkout(
    v_slack,
    v_day,
    timestamp '2026-12-09 22:00:00' at time zone 'Asia/Karachi'
  );

  if v_action is distinct from 'updated' or v_status is distinct from 'Present' then
    raise exception '22:00 expected updated / Present, got % / %', v_action, v_status;
  end if;

  select out_action into v_action
  from apply_channel_checkout(
    v_slack,
    v_day,
    timestamp '2026-12-09 12:00:00' at time zone 'Asia/Karachi'
  );

  if v_action is distinct from 'skipped_before_check_in' then
    raise exception 'before check-in expected skip, got %', v_action;
  end if;

  select out_action into v_action
  from apply_channel_checkout(
    'U_TEST_CHANNEL_MISSING',
    v_day,
    timestamp '2026-12-09 22:00:00' at time zone 'Asia/Karachi'
  );

  if v_action is distinct from 'skipped_no_employee' then
    raise exception 'unknown person expected skipped_no_employee, got %', v_action;
  end if;

  raise exception 'channel ok — rolling back';
exception
  when raise_exception then
    if SQLERRM = 'channel ok — rolling back' then
      null;
    else
      raise;
    end if;
end;
$channel$;
