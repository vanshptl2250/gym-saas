-- Gym OS — Member Expiry Lifecycle, Owner Previous-Day Unmark, and Reception QR Self Check-in
-- Run this migration once in your Supabase SQL Editor.

-- ============================================================================
-- 1. Allow NULL recorded_by ONLY for verified Reception QR self check-ins
--    and grant Owner-only DELETE permission to unmark attendance records.
-- ============================================================================

alter table public.attendance
  alter column recorded_by drop not null;

grant delete on public.attendance to authenticated;

drop policy if exists attendance_delete_owner on public.attendance;
create policy attendance_delete_owner on public.attendance
  for delete to authenticated
  using (
    gym_id = (select public.current_gym_id())
    and (select public.current_user_role()) = 'owner'
  );

-- ============================================================================
-- 2. Membership Lifecycle: Activate Member Account on Active/Upcoming Renewal
-- ============================================================================

create or replace function public.before_membership_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.membership_plans%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into v_plan
  from public.membership_plans
  where id = new.plan_id and gym_id = new.gym_id;

  if not found then
    raise exception 'Membership plan not found for this gym';
  end if;

  if not v_plan.active then
    raise exception 'Archived membership plans cannot be assigned';
  end if;

  new.plan_name_snapshot := v_plan.name;
  new.plan_price_paise := v_plan.price_paise;
  new.end_date := new.start_date + (v_plan.duration_days - 1);
  new.status := case
    when new.start_date > v_today then 'upcoming'
    when new.end_date < v_today then 'expired'
    else 'active'
  end;
  new.created_at := now();

  -- Reactivate member account whenever an active/upcoming (unexpired) plan is assigned or renewed
  if new.end_date >= v_today then
    update public.members
    set status = 'active', updated_at = now()
    where id = new.member_id and gym_id = new.gym_id;
  else
    -- Assigning a historical/expired plan with no current active/upcoming plan leaves/sets inactive
    if not exists (
      select 1 from public.member_memberships ms
      where ms.member_id = new.member_id
        and ms.gym_id = new.gym_id
        and ms.status <> 'cancelled'
        and ms.end_date >= v_today
    ) then
      update public.members
      set status = 'inactive', updated_at = now()
      where id = new.member_id and gym_id = new.gym_id;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.before_membership_insert() from public, anon, authenticated;

-- ============================================================================
-- 3. Attendance Insert Guard: Sync Expired Status, Single Daily Check-in,
--    and Owner Previous-Day Backfill
-- ============================================================================

create or replace function public.before_attendance_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_has_plans boolean;
  v_has_valid_plan boolean;
  v_exists boolean;
  v_is_qr boolean := (current_setting('gym_os.qr_checkin', true) = '1');
begin
  if v_is_qr then
    new.recorded_by := null;
  else
    new.recorded_by := (select auth.uid());
  end if;

  new.checked_in_at := coalesce(new.checked_in_at, now());
  new.checkin_date_ist := (new.checked_in_at at time zone 'Asia/Kolkata')::date;

  select status into v_status
  from public.members
  where id = new.member_id and gym_id = new.gym_id;

  if not found then
    raise exception 'Member not found for this gym';
  end if;

  if new.checkin_date_ist > v_today then
    raise exception 'Attendance cannot be marked for a future date (%)', new.checkin_date_ist;
  end if;

  -- Sync expired memberships -> inactive account automatically
  select exists(
    select 1 from public.member_memberships ms
    where ms.member_id = new.member_id
      and ms.gym_id = new.gym_id
      and ms.status <> 'cancelled'
  ) into v_has_plans;

  if v_has_plans then
    select exists(
      select 1 from public.member_memberships ms
      where ms.member_id = new.member_id
        and ms.gym_id = new.gym_id
        and ms.status <> 'cancelled'
        and ms.end_date >= v_today
    ) into v_has_valid_plan;

    if not v_has_valid_plan and v_status = 'active' then
      update public.members
      set status = 'inactive', updated_at = now()
      where id = new.member_id and gym_id = new.gym_id;
      v_status := 'inactive';
    end if;
  end if;

  -- Require active status for today's check-in and all QR scans; owners may backfill past days
  if v_status <> 'active' then
    if v_is_qr or new.checkin_date_ist = v_today or (select public.current_user_role()) <> 'owner' then
      raise exception 'Member account is inactive or membership has expired. Renew a plan to activate.';
    end if;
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

-- ============================================================================
-- 4. Public Reception QR Self Check-in RPCs (Zero Table Exposure to anon)
-- ============================================================================

create or replace function public.get_qr_gym_info(p_gym_id uuid)
returns table (
  gym_id uuid,
  gym_name text,
  city text
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id as gym_id, g.name as gym_name, g.city
  from public.gyms g
  where g.id = p_gym_id
  limit 1;
$$;

revoke all on function public.get_qr_gym_info(uuid) from public;
grant execute on function public.get_qr_gym_info(uuid) to anon, authenticated;

create or replace function public.qr_check_in_by_member_code(
  p_gym_id uuid,
  p_member_code text
)
returns table (
  attendance_id uuid,
  gym_name text,
  member_id uuid,
  member_name text,
  member_code text,
  checked_in_at timestamptz,
  checkin_date_ist date,
  already_checked_in boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym public.gyms%rowtype;
  v_clean text;
  v_member public.members%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_has_plans boolean;
  v_has_valid_plan boolean;
  v_existing public.attendance%rowtype;
  v_inserted public.attendance%rowtype;
begin
  select * into v_gym from public.gyms where id = p_gym_id;
  if not found then
    raise exception 'Invalid gym reception QR code.';
  end if;

  v_clean := upper(regexp_replace(trim(coalesce(p_member_code, '')), '\s+', '', 'g'));
  if v_clean = '' then
    raise exception 'Enter your Member ID (for example IV-1001).';
  end if;

  select * into v_member
  from public.members m
  where m.gym_id = p_gym_id
    and (
      upper(m.member_code) = v_clean
      or (v_clean ~ '^[0-9]+$' and upper(m.member_code) = ('IV-' || v_clean))
    )
  limit 1;

  if not found then
    raise exception 'Member ID "%" was not found at %. Please check the ID given at registration.', trim(p_member_code), v_gym.name;
  end if;

  select exists(
    select 1 from public.member_memberships ms
    where ms.member_id = v_member.id
      and ms.gym_id = p_gym_id
      and ms.status <> 'cancelled'
  ) into v_has_plans;

  if v_has_plans then
    select exists(
      select 1 from public.member_memberships ms
      where ms.member_id = v_member.id
        and ms.gym_id = p_gym_id
        and ms.status <> 'cancelled'
        and ms.end_date >= v_today
    ) into v_has_valid_plan;

    if not v_has_valid_plan then
      if v_member.status = 'active' then
        update public.members
        set status = 'inactive', updated_at = now()
        where id = v_member.id and gym_id = p_gym_id;
      end if;
      raise exception 'Membership expired for % (%). Your account is inactive — please renew at reception.', v_member.full_name, v_member.member_code;
    end if;
  end if;

  if v_member.status <> 'active' then
    raise exception 'Account for % (%) is inactive. Please ask reception to assign a plan.', v_member.full_name, v_member.member_code;
  end if;

  select * into v_existing
  from public.attendance a
  where a.gym_id = p_gym_id
    and a.member_id = v_member.id
    and a.checkin_date_ist = v_today
  limit 1;

  if found then
    return query select
      v_existing.id,
      v_gym.name,
      v_member.id,
      v_member.full_name,
      v_member.member_code,
      v_existing.checked_in_at,
      v_existing.checkin_date_ist,
      true;
    return;
  end if;

  perform set_config('gym_os.qr_checkin', '1', true);

  insert into public.attendance (gym_id, member_id, checked_in_at, checkin_date_ist, recorded_by, note)
  values (p_gym_id, v_member.id, now(), v_today, null, 'Self check-in via Reception QR')
  returning * into v_inserted;

  perform set_config('gym_os.qr_checkin', '', true);

  return query select
    v_inserted.id,
    v_gym.name,
    v_member.id,
    v_member.full_name,
    v_member.member_code,
    v_inserted.checked_in_at,
    v_inserted.checkin_date_ist,
    false;
end;
$$;

revoke all on function public.qr_check_in_by_member_code(uuid, text) from public;
grant execute on function public.qr_check_in_by_member_code(uuid, text) to anon, authenticated;
