-- Gym OS — Country-Aware 10-Digit Phone Numbers & Owner-Provisioned Receptionist Login
-- Run this migration once in your Supabase SQL Editor.

-- ============================================================================
-- 1. Replace Indian-only 6-9 phone restriction with clean 10-digit validation
--    and store selected country dialing code (+91, +1, +44, +971, etc.)
-- ============================================================================

do $$
declare
  v_con record;
begin
  for v_con in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where contype = 'c'
      and conrelid in ('public.gyms'::regclass, 'public.members'::regclass)
      and pg_get_constraintdef(oid) ilike '%phone%'
  loop
    execute format('alter table %s drop constraint if exists %I', v_con.tbl, v_con.conname);
  end loop;
end;
$$;

alter table public.gyms
  add column if not exists phone_country_code text not null default '+91';

alter table public.members
  add column if not exists phone_country_code text not null default '+91';

alter table public.gyms
  add constraint gyms_phone_10_digits_check check (phone ~ '^[0-9]{10}$'),
  add constraint gyms_phone_country_code_check check (phone_country_code ~ '^\+[0-9]{1,4}$');

alter table public.members
  add constraint members_phone_10_digits_check check (phone ~ '^[0-9]{10}$'),
  add constraint members_phone_country_code_check check (phone_country_code ~ '^\+[0-9]{1,4}$');

-- ============================================================================
-- 2. Update create_gym_workspace to accept optional phone country code
-- ============================================================================

create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default true,
  p_phone_country_code text default '+91'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_gym_id uuid;
  v_country text := coalesce(nullif(trim(p_phone_country_code), ''), '+91');
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if exists(select 1 from public.user_profiles where auth_user_id = v_uid) then
    raise exception 'User already belongs to a gym workspace';
  end if;

  if v_country !~ '^\+[0-9]{1,4}$' then
    raise exception 'Invalid country dialing code';
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.gyms (name, city, phone, phone_country_code)
  values (
    trim(p_gym_name),
    coalesce(nullif(trim(p_city), ''), 'India'),
    p_phone,
    v_country
  )
  returning id into v_gym_id;

  insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
  values (
    v_uid,
    v_gym_id,
    trim(p_owner_name),
    coalesce(v_email, ''),
    'owner',
    true
  );

  if p_seed_starter_plans then
    insert into public.membership_plans (gym_id, name, duration_days, price_paise, description, active)
    values
      (v_gym_id, 'Monthly Floor Access', 30, 250000, 'Full strength & cardio access for 30 days.', true),
      (v_gym_id, 'Quarterly Transformation', 90, 650000, '90-day floor access + initial assessment.', true),
      (v_gym_id, 'Half-Yearly Pro', 180, 1150000, '180-day full access + group conditioning.', true),
      (v_gym_id, 'Annual Founders', 365, 1999900, '365-day all-hours access.', true);
  end if;

  return v_gym_id;
end;
$$;

revoke all on function public.create_gym_workspace(text, text, text, text, boolean, text) from public, anon;
grant execute on function public.create_gym_workspace(text, text, text, text, boolean, text) to authenticated;

-- ============================================================================
-- 3. Secure Receptionist Provisioning RPC (Owner-only) & Staff Guard
-- ============================================================================

create or replace function public.guard_user_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.gym_id is distinct from old.gym_id or new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'Tenant mapping cannot be modified';
  end if;
  if (select public.current_user_role()) <> 'owner' then
    raise exception 'Only gym owners can modify staff profiles';
  end if;
  if new.auth_user_id = (select auth.uid()) and (not new.active or new.role <> 'owner') then
    raise exception 'Owner cannot disable or demote their own admin profile';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_user_profile_update() from public, anon, authenticated;

create or replace function public.create_receptionist_profile(
  p_receptionist_user_id uuid,
  p_full_name text,
  p_email text
)
returns public.user_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_uid uuid := auth.uid();
  v_gym_id uuid := (select public.current_gym_id());
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_auth_email text;
  v_created public.user_profiles%rowtype;
begin
  if v_owner_uid is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) <> 'owner' or v_gym_id is null then
    raise exception 'Only an active gym owner can add a receptionist login';
  end if;

  if p_receptionist_user_id is null or p_receptionist_user_id = v_owner_uid then
    raise exception 'Invalid receptionist account identifier';
  end if;

  if char_length(v_clean_name) < 2 then
    raise exception 'Enter receptionist full name (at least 2 characters)';
  end if;

  select lower(trim(u.email)) into v_auth_email
  from auth.users u
  where u.id = p_receptionist_user_id;

  if not found or v_auth_email is null or v_auth_email <> v_clean_email then
    raise exception 'Auth account verification failed for receptionist email';
  end if;

  if exists(select 1 from public.user_profiles up where up.auth_user_id = p_receptionist_user_id) then
    raise exception 'This email already belongs to a gym staff profile';
  end if;

  insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
  values (p_receptionist_user_id, v_gym_id, v_clean_name, v_clean_email, 'receptionist', true)
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.create_receptionist_profile(uuid, text, text) from public, anon;
grant execute on function public.create_receptionist_profile(uuid, text, text) to authenticated;

-- ============================================================================
-- 4. Enable Realtime Publication for Attendance Table (Live Desk Sync)
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.attendance;
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;
