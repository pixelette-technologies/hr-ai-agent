-- Join and leave events for meeting 88681417651.
-- Append-only. Not attendance. hr_app may insert and select, never update or delete.

create table zoom_participant_events (
  id bigint generated always as identity primary key,
  meeting_id text not null,
  event_kind text not null,
  display_name text not null,
  occurred_at timestamptz not null,
  slack_user_id text,
  match_label text not null,
  zoom_request_id text not null,
  created_at timestamptz not null default now(),
  constraint zoom_participant_events_meeting_check check (meeting_id = '88681417651'),
  constraint zoom_participant_events_kind_check check (event_kind in ('joined', 'left')),
  constraint zoom_participant_events_label_check check (
    match_label in ('matched', 'not_in_directory')
  ),
  constraint zoom_participant_events_match_check check (
    (match_label = 'matched' and slack_user_id is not null)
    or (match_label = 'not_in_directory' and slack_user_id is null)
  )
);

create unique index zoom_participant_events_request_uidx
  on zoom_participant_events (zoom_request_id);

create index zoom_participant_events_occurred_idx
  on zoom_participant_events (occurred_at);

comment on table zoom_participant_events is
  'Zoom join and leave feed for meeting 88681417651. Phase 3 reads it. It is not attendance.';

grant select, insert on zoom_participant_events to hr_app;

grant usage, select on sequence zoom_participant_events_id_seq to hr_app;

revoke update, delete on zoom_participant_events from hr_app;

insert into schema_migrations (version) values ('003_zoom_participant_events');
