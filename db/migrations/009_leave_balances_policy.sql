-- Leave policy balances: annual, casual, sick, paternity.
-- Yearly reset with annual carry capped at 3. hr_app may execute the reset.

alter table leave_balances
  add column if not exists annual_days numeric(5, 2) not null default 14,
  add column if not exists paternity_days numeric(5, 2) not null default 5,
  add column if not exists balance_year smallint not null default 2026;

alter table leave_balances
  drop constraint if exists leave_balances_nonnegative_check;

alter table leave_balances
  add constraint leave_balances_nonnegative_check check (
    sick_days >= 0
    and casual_days >= 0
    and annual_days >= 0
    and paternity_days >= 0
  );

update leave_balances
set
  annual_days = coalesce(annual_days, 14),
  paternity_days = coalesce(paternity_days, 5),
  balance_year = coalesce(balance_year, 2026);

insert into leave_balances (employee_id, sick_days, casual_days, annual_days, paternity_days, probation, balance_year)
select
  e.id,
  8,
  10,
  14,
  5,
  false,
  2026
from employees e
where e.deleted_at is null
  and not exists (
    select 1 from leave_balances b where b.employee_id = e.id
  );

alter table leave_requests
  drop constraint if exists leave_requests_type_check;

alter table leave_requests
  add constraint leave_requests_type_check check (
    leave_type in ('sick', 'casual', 'emergency', 'other', 'annual', 'paternity')
  );

comment on table leave_balances is
  'Pixelette paid leave balances. Defaults: annual 14, casual 10, sick 8, paternity 5 working days. Jan 1 reset: casual/sick/paternity to defaults; annual = 14 + least(unused, 3). Probation flag does not rewrite day counts. Festival holidays are out of scope.';

create or replace function reset_leave_balances_for_year(p_year integer)
returns integer
language plpgsql
as $fn$
declare
  v_updated integer := 0;
begin
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'balance year is required and must be between 2000 and 2100';
  end if;

  update leave_balances
  set
    annual_days = 14 + least(annual_days, 3),
    casual_days = 10,
    sick_days = 8,
    paternity_days = 5,
    balance_year = p_year,
    updated_at = now()
  where balance_year < p_year;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$fn$;

comment on function reset_leave_balances_for_year(integer) is
  'Idempotent calendar-year reset. Rows with balance_year already at p_year are left alone. Annual carry max 3.';

grant execute on function reset_leave_balances_for_year(integer) to hr_app;

insert into schema_migrations (version) values ('009_leave_balances_policy');
