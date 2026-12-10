-- Friday uses the same 13:05 check-in.
-- Jummah is a break: the leave time is not judged, the return must be by 14:15.
-- That gap is the daily break. A later return is Late.
-- Early departure only after 22:00, when checkout is before 22:00.
-- A missing event is not an absence. Screen sharing is not recorded.

create or replace function apply_zoom_attendance(p_work_date date)
returns table (
  out_employee_id bigint,
  out_slack_user_id text,
  out_action text,
  out_attendance_record_id bigint
)
language plpgsql
as $fn$
declare
  v_tz text := 'Asia/Karachi';
  v_meeting text := '88681417651';
  v_actor text := 'zoom-attendance';
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_bilal_cutoff timestamptz;
  v_bilal_check_in timestamptz;
  r record;
  v_emp_id bigint;
  v_emp_name text;
  v_existing_id bigint;
  v_existing_source text;
  v_existing_in timestamptz;
  v_existing_out timestamptz;
  v_existing_net numeric(4, 2);
  v_existing_status text;
  v_existing_note text;
  v_has_correction boolean;
  v_check_in timestamptz;
  v_check_out timestamptz;
  v_net numeric(4, 2);
  v_status text := 'Present';
  v_note text;
  v_on_time_until timestamptz;
  v_shift_end timestamptz;
  v_back_by timestamptz;
  v_back_late boolean;
  v_last_kind text;
  v_break_start timestamptz;
  v_break_end timestamptz;
  v_break_secs numeric := 0;
  v_span_secs numeric;
  v_row_changed boolean;
  v_breaks_added integer;
  v_record_id bigint;
  v_is_bilal_exception boolean;
  ev record;
  prev_kind text;
  prev_at timestamptz;
begin
  if p_work_date is null then
    raise exception 'work_date is required';
  end if;

  -- One writer at a time for this Pakistan date.
  perform pg_advisory_xact_lock(
    hashtextextended('apply_zoom_attendance:' || p_work_date::text, 0)
  );

  v_day_start := (p_work_date::timestamp at time zone v_tz);
  v_day_end := ((p_work_date + 1)::timestamp at time zone v_tz);
  v_back_by := (p_work_date::timestamp + time '14:15') at time zone v_tz;
  v_bilal_cutoff := (timestamp '2026-12-10 16:30:00' at time zone v_tz);
  v_bilal_check_in := (timestamp '2026-12-10 13:00:00' at time zone v_tz);

  for r in
    select distinct z.slack_user_id
    from zoom_participant_events z
    where z.meeting_id = v_meeting
      and z.match_label = 'matched'
      and z.slack_user_id is not null
      and z.occurred_at >= v_day_start
      and z.occurred_at < v_day_end
    order by z.slack_user_id
  loop
    v_emp_id := null;
    v_emp_name := null;
    v_existing_id := null;
    v_existing_source := null;
    v_existing_in := null;
    v_existing_out := null;
    v_existing_net := null;
    v_existing_status := null;
    v_existing_note := null;
    v_has_correction := false;
    v_check_in := null;
    v_check_out := null;
    v_net := null;
    v_note := null;
    v_last_kind := null;
    v_break_secs := 0;
    v_row_changed := false;
    v_breaks_added := 0;
    v_record_id := null;
    v_is_bilal_exception := false;
    v_back_late := false;
    prev_kind := null;
    prev_at := null;

    select e.id, e.full_name
      into v_emp_id, v_emp_name
    from employees e
    where e.deleted_at is null
      and e.status = 'active'
      and e.slack_user_id = r.slack_user_id
    limit 1;

    if v_emp_id is null then
      out_employee_id := null;
      out_slack_user_id := r.slack_user_id;
      out_action := 'skipped_no_employee';
      out_attendance_record_id := null;
      return next;
      continue;
    end if;

    v_is_bilal_exception := (
      p_work_date = date '2026-12-10'
      and r.slack_user_id = 'U09CK74P961'
    );

    select ar.id, ar.source, ar.check_in, ar.check_out, ar.net_hours, ar.status, ar.note
      into v_existing_id, v_existing_source, v_existing_in, v_existing_out,
           v_existing_net, v_existing_status, v_existing_note
    from attendance_records ar
    where ar.employee_id = v_emp_id
      and ar.work_date = p_work_date
    for update;

    if v_existing_id is not null and v_existing_source = 'SLACK' then
      out_employee_id := v_emp_id;
      out_slack_user_id := r.slack_user_id;
      out_action := 'skipped_slack';
      out_attendance_record_id := v_existing_id;
      return next;
      continue;
    end if;

    if v_existing_id is not null then
      select exists (
        select 1
        from attendance_corrections c
        where c.attendance_record_id = v_existing_id
      ) into v_has_correction;

      if v_has_correction then
        out_employee_id := v_emp_id;
        out_slack_user_id := r.slack_user_id;
        out_action := 'skipped_correction';
        out_attendance_record_id := v_existing_id;
        return next;
        continue;
      end if;
    end if;

    if v_is_bilal_exception then
      v_check_in := v_bilal_check_in;
      v_note := 'Zoom feed 2026-12-10; check-in set to 13:00 Asia/Karachi (test events ignored)';
    else
      select z.occurred_at
        into v_check_in
      from zoom_participant_events z
      where z.meeting_id = v_meeting
        and z.match_label = 'matched'
        and z.slack_user_id = r.slack_user_id
        and z.event_kind = 'joined'
        and z.occurred_at >= v_day_start
        and z.occurred_at < v_day_end
      order by z.occurred_at
      limit 1;

      if v_check_in is null then
        out_employee_id := v_emp_id;
        out_slack_user_id := r.slack_user_id;
        out_action := 'skipped_no_join';
        out_attendance_record_id := v_existing_id;
        return next;
        continue;
      end if;

      v_note := null;
    end if;

    v_check_out := null;
    v_last_kind := null;
    select z.occurred_at, z.event_kind
      into v_check_out, v_last_kind
    from zoom_participant_events z
    where z.meeting_id = v_meeting
      and z.match_label = 'matched'
      and z.slack_user_id = r.slack_user_id
      and z.occurred_at >= v_day_start
      and z.occurred_at < v_day_end
      and (
        not v_is_bilal_exception
        or z.occurred_at >= v_bilal_cutoff
      )
    order by z.occurred_at desc
    limit 1;

    if v_last_kind is distinct from 'left' then
      v_check_out := null;
    end if;

    if v_check_out is not null and v_check_out < v_check_in then
      v_check_out := null;
    end if;

    v_break_secs := 0;
    prev_kind := null;
    prev_at := null;
    for ev in
      select z.occurred_at, z.event_kind
      from zoom_participant_events z
      where z.meeting_id = v_meeting
        and z.match_label = 'matched'
        and z.slack_user_id = r.slack_user_id
        and z.occurred_at >= v_day_start
        and z.occurred_at < v_day_end
        and (
          not v_is_bilal_exception
          or z.occurred_at >= v_bilal_cutoff
        )
      order by z.occurred_at
    loop
      if prev_kind = 'left'
         and ev.event_kind = 'joined'
         and prev_at is not null
         and prev_at >= v_check_in
         and ev.occurred_at >= prev_at then
        v_break_secs := v_break_secs
          + extract(epoch from (ev.occurred_at - prev_at));
        if extract(isodow from p_work_date) = 5
           and prev_at < v_back_by
           and ev.occurred_at > v_back_by then
          v_back_late := true;
        end if;
      end if;
      prev_kind := ev.event_kind;
      prev_at := ev.occurred_at;
    end loop;

    if extract(isodow from p_work_date) = 5
       and prev_kind = 'left'
       and prev_at is not null
       and prev_at >= v_check_in
       and prev_at < v_back_by
       and (
         p_work_date < (timezone(v_tz, now()))::date
         or now() >= v_back_by
       ) then
      v_back_late := true;
    end if;

    if v_check_in is not null and v_check_out is not null then
      v_span_secs := extract(epoch from (v_check_out - v_check_in));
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

    -- 13:00 plus 5 minutes, including Friday.
    v_on_time_until := (p_work_date::timestamp + time '13:05') at time zone v_tz;
    v_shift_end := (p_work_date::timestamp + time '22:00') at time zone v_tz;

    if v_back_late then
      v_note := concat_ws('; ', v_note, 'back after 14:15');
    end if;

    v_status := 'Present';
    if v_check_in > v_on_time_until or v_back_late then
      v_status := 'Late';
    end if;

    -- A leave before 22:00 is still a break while the shift is open.
    if v_check_out is not null
       and v_check_out < v_shift_end
       and (
         p_work_date < (timezone(v_tz, now()))::date
         or now() >= v_shift_end
       ) then
      if v_check_in > v_on_time_until then
        v_note := concat_ws('; ', v_note, 'late check-in');
      end if;
      v_status := 'Early Departure';
    end if;

    if v_existing_id is null then
      v_row_changed := true;
    elsif v_existing_in is distinct from v_check_in
       or v_existing_out is distinct from v_check_out
       or v_existing_net is distinct from v_net
       or v_existing_status is distinct from v_status
       or v_existing_source is distinct from 'ZOOM'
       or (
         v_note is not null
         and v_existing_note is distinct from v_note
       ) then
      v_row_changed := true;
    else
      v_row_changed := false;
    end if;

    if v_row_changed then
      insert into attendance_records (
        employee_id, work_date, check_in, check_out, net_hours, source, note, status, updated_at
      ) values (
        v_emp_id, p_work_date, v_check_in, v_check_out, v_net, 'ZOOM', v_note, v_status, now()
      )
      on conflict (employee_id, work_date) do update set
        check_in = excluded.check_in,
        check_out = excluded.check_out,
        net_hours = excluded.net_hours,
        source = excluded.source,
        note = coalesce(excluded.note, attendance_records.note),
        status = excluded.status,
        updated_at = now()
      where attendance_records.source is distinct from 'SLACK'
        and not exists (
          select 1
          from attendance_corrections c
          where c.attendance_record_id = attendance_records.id
        )
      returning id into v_record_id;

      if v_record_id is null then
        select ar.id, ar.source
          into v_existing_id, v_existing_source
        from attendance_records ar
        where ar.employee_id = v_emp_id
          and ar.work_date = p_work_date;

        if v_existing_source = 'SLACK' then
          out_employee_id := v_emp_id;
          out_slack_user_id := r.slack_user_id;
          out_action := 'skipped_slack';
          out_attendance_record_id := v_existing_id;
          return next;
          continue;
        end if;

        out_employee_id := v_emp_id;
        out_slack_user_id := r.slack_user_id;
        out_action := 'skipped_correction';
        out_attendance_record_id := v_existing_id;
        return next;
        continue;
      end if;
    else
      v_record_id := v_existing_id;
    end if;

    v_breaks_added := 0;
    prev_kind := null;
    prev_at := null;
    for ev in
      select z.occurred_at, z.event_kind
      from zoom_participant_events z
      where z.meeting_id = v_meeting
        and z.match_label = 'matched'
        and z.slack_user_id = r.slack_user_id
        and z.occurred_at >= v_day_start
        and z.occurred_at < v_day_end
        and (
          not v_is_bilal_exception
          or z.occurred_at >= v_bilal_cutoff
        )
      order by z.occurred_at
    loop
      if prev_kind = 'left'
         and ev.event_kind = 'joined'
         and prev_at is not null
         and prev_at >= v_check_in
         and ev.occurred_at >= prev_at then
        v_break_start := prev_at;
        v_break_end := ev.occurred_at;
        insert into attendance_breaks (
          attendance_record_id, started_at, ended_at, note
        )
        select v_record_id, v_break_start, v_break_end,
          case
            when extract(isodow from p_work_date) = 5 and v_break_start < v_back_by
            then 'daily break'
            else null
          end
        where not exists (
          select 1
          from attendance_breaks b
          where b.attendance_record_id = v_record_id
            and b.started_at = v_break_start
        );
        if found then
          v_breaks_added := v_breaks_added + 1;
        end if;
      end if;
      prev_kind := ev.event_kind;
      prev_at := ev.occurred_at;
    end loop;

    if v_row_changed or v_breaks_added > 0 then
      insert into audit_log (actor, action, entity_type, entity_id, detail)
      values (
        v_actor,
        'write',
        'attendance_records',
        v_record_id::text,
        'Zoom attendance ' || v_status || ' for '
          || coalesce(v_emp_name, r.slack_user_id)
          || ' on '
          || p_work_date::text
      );
    end if;

    out_employee_id := v_emp_id;
    out_slack_user_id := r.slack_user_id;
    out_action := case
      when v_row_changed or v_breaks_added > 0 then 'upserted'
      else 'unchanged'
    end;
    out_attendance_record_id := v_record_id;
    return next;
  end loop;
end;
$fn$;

comment on function apply_zoom_attendance(date) is
  'Zoom writer. On time through 13:05 Asia/Karachi, including Friday. Friday return by 14:15 is the daily break. Early departure after 22:00 when checkout is earlier. Bilal 2026-12-10 check-in is 13:00.';

grant execute on function apply_zoom_attendance(date) to hr_app;

insert into schema_migrations (version) values ('006_friday_break_return');
