-- Gym OS — Sequential Member IDs (1, 2, 3...) Instead of Large Prefixed IDs (IV-1001)
-- Run this migration in your Supabase SQL Editor.

-- ============================================================================
-- 1. Set Default Member Sequence Start to 1 and Reset Clean Gyms to 1
-- ============================================================================

alter table public.gyms
  alter column next_member_seq set default 1;

-- Idempotently reset gyms that have no plain numeric member codes yet so the next added member starts at 1
update public.gyms g
set next_member_seq = 1
where not exists (
  select 1
  from public.members m
  where m.gym_id = g.id
    and m.member_code ~ '^[0-9]+$'
);

-- ============================================================================
-- 2. Generate Clean Sequential Member IDs ('1', '2', '3'...) on Insert
-- ============================================================================

create or replace function public.before_member_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  seq_num integer;
begin
  if tg_op = 'INSERT' then
    if new.member_code is null or trim(new.member_code) = '' or new.member_code = 'AUTO' then
      loop
        update public.gyms
        set next_member_seq = next_member_seq + 1
        where id = new.gym_id
        returning next_member_seq - 1 into seq_num;

        exit when not exists (
          select 1
          from public.members m
          where m.gym_id = new.gym_id
            and m.member_code = seq_num::text
        );
      end loop;

      new.member_code := seq_num::text;
    end if;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.before_member_write() from public, anon, authenticated;

-- ============================================================================
-- 3. Update QR Check-in RPC to Accept Clean Numeric IDs (and Legacy IV-* IDs)
-- ============================================================================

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
  v_numeric text;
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
    raise exception 'Enter your Member ID (for example 1).';
  end if;

  v_numeric := regexp_replace(v_clean, '^#', '');

  select * into v_member
  from public.members m
  where m.gym_id = p_gym_id
    and (
      upper(m.member_code) = v_clean
      or (v_numeric ~ '^[0-9]+$' and (upper(m.member_code) = v_numeric or upper(m.member_code) = ('IV-' || v_numeric)))
      or (v_clean ~ '^IV-[0-9]+$' and upper(m.member_code) = substring(v_clean from 4))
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
