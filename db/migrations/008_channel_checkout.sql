-- A #remote-attendance checkout sets that day's check_out.
-- A correction is written first so apply_zoom_attendance leaves the row alone.
-- A stated time before 22:00 is Early Departure. No clock time is not this function's job.

create or replace function apply_channel_checkout(
  p_slack_user_id text,
  p_work_date date,
  p_check_out timestamptz
)
returns table (
  out_action text,
  out_employee_id bigint,
  out_attendance_record_id bigint,
  out_status text,
  out_work_date date
)
language plpgsql
as $fn$
declare
  v_tz text := 'Asia/Karachi';
  v_actor text := 'channel-checkout';
  v_emp_id bigint;
  v_emp_name text;
  v_record_id bigint;
  v_check_in timestamptz;
  v_old_out timestamptz;
  v_old_status text;
  v_old_net numeric(4, 2);
  v_note text;
  v_break_secs numeric := 0;
  v_span_secs numeric;
  v_net numeric(4, 2);
  v_status text;
  v_on_time_until timestamptz;
  v_shift_end timestamptz;
  v_late boolean := false;
begin
  if p_slack_user_id is null or length(btrim(p_slack_user_id)) = 0 then
    raise exception 'slack_user_id is required';
  end if;
  if p_work_date is null or p_check_out is null then
    raise exception 'work_date and check_out are required';
  end if;

  if p_work_date > (timezone(v_tz, now()))::date then
    out_action := 'skipped_future';
    out_employee_id := null;
    out_attendance_record_id := null;
    out_status := null;
    out_work_date := p_work_date;
    return next;
    return;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'channel-checkout:' || p_slack_user_id || ':' || p_work_date::text,
      0
    )
  );

  select e.id, e.full_name
    into v_emp_id, v_emp_name
  from employees e
  where e.deleted_at is null
    and e.status = 'active'
    and e.slack_user_id = p_slack_user_id
  limit 1;

  if v_emp_id is null then
    out_action := 'skipped_no_employee';
    out_employee_id := null;
    out_attendance_record_id := null;
    out_status := null;
    out_work_date := p_work_date;
    return next;
    return;
  end if;

  select ar.id, ar.check_in, ar.check_out, ar.status, ar.net_hours, ar.note
    into v_record_id, v_check_in, v_old_out, v_old_status, v_old_net, v_note
  from attendance_records ar
  where ar.employee_id = v_emp_id
    and ar.work_date = p_work_date
  for update;

  if v_record_id is null then
    out_action := 'skipped_no_row';
    out_employee_id := v_emp_id;
    out_attendance_record_id := null;
    out_status := null;
    out_work_date := p_work_date;
    return next;
    return;
  end if;

  if v_check_in is not null and p_check_out < v_check_in then
    out_action := 'skipped_before_check_in';
    out_employee_id := v_emp_id;
    out_attendance_record_id := v_record_id;
    out_status := v_old_status;
    out_work_date := p_work_date;
    return next;
    return;
  end if;

  if v_old_out is not distinct from p_check_out then
    out_action := 'unchanged';
    out_employee_id := v_emp_id;
    out_attendance_record_id := v_record_id;
    out_status := v_old_status;
    out_work_date := p_work_date;
    return next;
    return;
  end if;

  if v_check_in is not null then
    select coalesce(sum(extract(epoch from (b.ended_at - b.started_at))), 0)
      into v_break_secs
    from attendance_breaks b
    where b.attendance_record_id = v_record_id
      and b.ended_at is not null
      and b.started_at >= v_check_in
      and b.started_at < p_check_out;

    v_span_secs := extract(epoch from (p_check_out - v_check_in));
    if v_span_secs < v_break_secs then
      v_net := 0;
    else
      v_net := round(((v_span_secs - v_break_secs) / 3600.0)::numeric, 2);
    end if;
    if v_net > 24 then
      v_net := 24;
    end if;
    if v_net < 0 then
      v_net := 0;
    end if;
  else
    v_net := null;
  end if;

  v_on_time_until := (p_work_date::timestamp + time '13:05') at time zone v_tz;
  v_shift_end := (p_work_date::timestamp + time '22:00') at time zone v_tz;
  v_late := v_check_in is not null and v_check_in > v_on_time_until;

  if v_check_in is null then
    v_status := 'Pending HR Review';
  elsif p_check_out < v_shift_end then
    v_status := 'Early Departure';
  elsif v_late then
    v_status := 'Late';
  else
    v_status := 'Present';
  end if;

  if v_note is null or v_note not like '%channel checkout%' then
    v_note := concat_ws('; ', v_note, 'channel checkout');
  end if;
  if v_late and v_status = 'Early Departure'
     and v_note not like '%late check-in%' then
    v_note := concat_ws('; ', v_note, 'late check-in');
  end if;

  insert into attendance_corrections (
    attendance_record_id, employee_id, field_name,
    previous_value, new_value, reason, corrected_by
  ) values (
    v_record_id,
    v_emp_id,
    'check_out',
    to_char(v_old_out at time zone v_tz, 'YYYY-MM-DD HH24:MI'),
    to_char(p_check_out at time zone v_tz, 'YYYY-MM-DD HH24:MI'),
    'channel checkout',
    p_slack_user_id
  );

  if v_old_status is distinct from v_status then
    insert into attendance_corrections (
      attendance_record_id, employee_id, field_name,
      previous_value, new_value, reason, corrected_by
    ) values (
      v_record_id,
      v_emp_id,
      'status',
      v_old_status,
      v_status,
      'channel checkout',
      p_slack_user_id
    );
  end if;

  update attendance_records
  set check_out = p_check_out,
      net_hours = v_net,
      note = v_note,
      status = v_status,
      updated_at = now()
  where id = v_record_id;

  insert into audit_log (actor, action, entity_type, entity_id, detail)
  values (
    v_actor,
    'write',
    'attendance_records',
    v_record_id::text,
    'Channel checkout '
      || v_status
      || ' for '
      || coalesce(v_emp_name, p_slack_user_id)
      || ' on '
      || p_work_date::text
  );

  out_action := 'updated';
  out_employee_id := v_emp_id;
  out_attendance_record_id := v_record_id;
  out_status := v_status;
  out_work_date := p_work_date;
  return next;
end;
$fn$;

comment on function apply_channel_checkout(text, date, timestamptz) is
  'Sets check_out from a #remote-attendance post. Writes a correction first so the Zoom writer leaves the row alone.';

grant execute on function apply_channel_checkout(text, date, timestamptz) to hr_app;

insert into schema_migrations (version) values ('008_channel_checkout');
