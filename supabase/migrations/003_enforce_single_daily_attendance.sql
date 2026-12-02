-- Gym OS — Enforce Single Daily Attendance Per Member (Allowing Previous Days)
-- Keeps one check-in per member per IST calendar day while supporting backdated entries.

update public.gyms
set duplicate_checkin_rule = 'block_same_day'
where duplicate_checkin_rule <> 'block_same_day';

create or replace function public.before_attendance_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_exists boolean;
begin
  new.recorded_by := (select auth.uid());
  new.checked_in_at := coalesce(new.checked_in_at, now());
  new.checkin_date_ist := (new.checked_in_at at time zone 'Asia/Kolkata')::date;

  select status into v_status
  from public.members
  where id = new.member_id and gym_id = new.gym_id;

  if not found then
    raise exception 'Member not found for this gym';
  end if;

  if v_status <> 'active' then
    raise exception 'Inactive members cannot be checked in';
  end if;

  if new.checkin_date_ist > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Attendance cannot be marked for a future date (%)', new.checkin_date_ist;
  end if;

  select exists(
    select 1
    from public.attendance a
    where a.gym_id = new.gym_id
      and a.member_id = new.member_id
      and a.checkin_date_ist = new.checkin_date_ist
  ) into v_exists;

  if v_exists then
    raise exception 'Member is already checked in on (%).', new.checkin_date_ist;
  end if;

  return new;
end;
$$;

revoke all on function public.before_attendance_insert() from public, anon, authenticated;
