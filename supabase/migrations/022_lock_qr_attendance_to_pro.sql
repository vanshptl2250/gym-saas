-- 022_lock_qr_attendance_to_pro.sql
-- Restricts QR self check-in and QR walk-in trial registration strictly to
-- Pro and Enterprise plans. Free / Basic / 14-day Basic trial gyms keep manual
-- desk check-in while QR attendance unlocks automatically on upgrade.

create or replace function public.gym_has_qr_attendance(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1
    from public.gyms g
    join public.saas_plans p on p.id = g.subscription_plan_id
    where g.id = p_gym_id
      and lower(p.slug) in ('pro', 'enterprise')
  );
$$;

grant execute on function public.gym_has_qr_attendance(uuid) to anon, authenticated;

create or replace function public.get_my_gym_plan_limits()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'plan_id', p.id,
    'plan_slug', p.slug,
    'plan_name', coalesce(p.name, 'Standard'),
    'max_members', p.max_members,
    'current_members', (select count(*)::int from public.members m where m.gym_id = g.id),
    'max_trainers', p.max_trainers,
    'current_trainers', (select count(*)::int from public.user_profiles s where s.gym_id = g.id and s.role <> 'owner' and s.active = true),
    'max_branches', coalesce(p.max_branches, 1),
    'subscription_status', g.subscription_status,
    'trial_ends_at', g.trial_ends_at,
    'qr_attendance_enabled', public.gym_has_qr_attendance(g.id)
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.get_my_gym_plan_limits() to authenticated;

drop function if exists public.get_qr_gym_info(uuid);
create or replace function public.get_qr_gym_info(p_gym_id uuid)
returns table(gym_id uuid, gym_name text, city text, logo_url text, qr_enabled boolean)
language sql
stable
security definer
set search_path to ''
as $$
  select
    g.id as gym_id,
    g.name as gym_name,
    g.city,
    g.logo_url,
    public.gym_has_qr_attendance(g.id) as qr_enabled
  from public.gyms g
  where g.id = p_gym_id
  limit 1;
$$;

grant execute on function public.get_qr_gym_info(uuid) to anon, authenticated;

create or replace function public.qr_check_in_by_member_code(p_gym_id uuid, p_member_code text)
returns table(
  attendance_id uuid,
  gym_name text,
  member_id uuid,
  member_name text,
  member_code text,
  checked_in_at timestamp with time zone,
  checkin_date_ist date,
  already_checked_in boolean
)
language plpgsql
security definer
set search_path to ''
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

  if not public.gym_has_qr_attendance(p_gym_id) then
    raise exception 'QR attendance is available on Pro and Enterprise plans only. Please mark attendance at reception or upgrade your plan.';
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

create or replace function public.qr_register_trial_visitor(
  p_gym_id uuid,
  p_full_name text,
  p_phone text,
  p_address text,
  p_notes text default ''::text
)
returns table(
  visitor_id uuid,
  gym_name text,
  visitor_name text,
  visitor_phone text,
  visitor_address text,
  visitor_notes text,
  visit_date_ist date,
  visited_at timestamp with time zone
)
language plpgsql
security definer
set search_path to ''
as $$
#variable_conflict use_column
declare
  v_gym public.gyms%rowtype;
  v_name text;
  v_phone text;
  v_address text;
  v_notes text;
  v_inserted public.trial_visitors%rowtype;
begin
  select g.* into v_gym from public.gyms g where g.id = p_gym_id;
  if not found then
    raise exception 'Invalid gym reception QR code.';
  end if;

  if v_gym.account_status <> 'active' then
    raise exception 'This gym workspace is currently unavailable.';
  end if;

  if not public.gym_has_qr_attendance(p_gym_id) then
    raise exception 'QR check-in is available on Pro and Enterprise plans only. Please register at reception.';
  end if;

  v_name := trim(coalesce(p_full_name, ''));
  if char_length(v_name) < 2 then
    raise exception 'Enter your full name (minimum 2 characters).';
  end if;

  v_phone := regexp_replace(trim(coalesce(p_phone, '')), '\D', '', 'g');
  if char_length(v_phone) < 10 then
    raise exception 'Enter a valid 10-digit phone number.';
  end if;

  v_address := trim(coalesce(p_address, ''));
  if char_length(v_address) < 2 then
    raise exception 'Enter your address or locality.';
  end if;

  v_notes := trim(coalesce(p_notes, ''));

  insert into public.trial_visitors (
    gym_id,
    full_name,
    phone,
    address,
    notes,
    visit_date_ist,
    visited_at
  )
  values (
    v_gym.id,
    v_name,
    v_phone,
    v_address,
    v_notes,
    (now() at time zone 'Asia/Kolkata')::date,
    now()
  )
  returning * into v_inserted;

  return query
  select
    v_inserted.id,
    v_gym.name,
    v_inserted.full_name,
    v_inserted.phone,
    v_inserted.address,
    v_inserted.notes,
    v_inserted.visit_date_ist,
    v_inserted.visited_at;
end;
$$;
