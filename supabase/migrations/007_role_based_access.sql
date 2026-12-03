-- Gym OS — Multi-Role Staff Access Control (Owner, Branch Manager, Receptionist, Floor Trainer)
-- Run this migration once in your Supabase SQL Editor.

-- ============================================================================
-- 1. Expand user_profiles.role to support Owner, Manager, Receptionist, Trainer
-- ============================================================================

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.user_profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%role%'
  loop
    execute format('alter table public.user_profiles drop constraint if exists %I', v_con);
  end loop;
end $$;

alter table public.user_profiles
  add constraint user_profiles_role_check
  check (role in ('owner', 'manager', 'receptionist', 'trainer'));

-- ============================================================================
-- 2. Owner-only Staff Provisioning RPC (Manager / Receptionist / Trainer)
-- ============================================================================

create or replace function public.create_staff_profile(
  p_staff_user_id uuid,
  p_full_name text,
  p_email text,
  p_role text default 'receptionist'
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
  v_clean_role text := lower(trim(coalesce(p_role, 'receptionist')));
  v_auth_email text;
  v_created public.user_profiles%rowtype;
begin
  if v_owner_uid is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) <> 'owner' or v_gym_id is null then
    raise exception 'Only an active gym owner can provision staff accounts';
  end if;

  if v_clean_role not in ('manager', 'receptionist', 'trainer') then
    raise exception 'Invalid staff role: %', p_role;
  end if;

  if p_staff_user_id is null or p_staff_user_id = v_owner_uid then
    raise exception 'Invalid staff account identifier';
  end if;

  if char_length(v_clean_name) < 2 then
    raise exception 'Enter staff full name (at least 2 characters)';
  end if;

  select lower(trim(u.email)) into v_auth_email
  from auth.users u
  where u.id = p_staff_user_id;

  if not found or v_auth_email is null or v_auth_email <> v_clean_email then
    raise exception 'Auth account verification failed for staff email';
  end if;

  if exists(select 1 from public.user_profiles up where up.auth_user_id = p_staff_user_id) then
    raise exception 'This email already belongs to a gym staff profile';
  end if;

  insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
  values (p_staff_user_id, v_gym_id, v_clean_name, v_clean_email, v_clean_role, true)
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.create_staff_profile(uuid, text, text, text) from public, anon;
grant execute on function public.create_staff_profile(uuid, text, text, text) to authenticated;

-- ============================================================================
-- 3. Role-Enforced Row Level Security on Tenant Tables
-- ============================================================================

-- Members: trainers can read for check-in; only Owner/Manager/Receptionist can insert or edit
drop policy if exists members_insert_gym on public.members;
create policy members_insert_gym on public.members
  for insert to authenticated
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager', 'receptionist')
  );

drop policy if exists members_update_gym on public.members;
create policy members_update_gym on public.members
  for update to authenticated
  using (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager', 'receptionist')
  )
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager', 'receptionist')
  );

-- Membership Plans: Owner & Manager manage catalog
drop policy if exists plans_insert_owner on public.membership_plans;
create policy plans_insert_owner on public.membership_plans
  for insert to authenticated
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  );

drop policy if exists plans_update_owner on public.membership_plans;
create policy plans_update_owner on public.membership_plans
  for update to authenticated
  using (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  )
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  );

-- Member Memberships: Owner & Manager assign/renew plans; Owner may update
drop policy if exists memberships_insert_gym on public.member_memberships;
create policy memberships_insert_gym on public.member_memberships
  for insert to authenticated
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  );

-- Payments: financial ledger restricted to Owner & Manager (reversals stay Owner-only in trigger)
drop policy if exists payments_select_gym on public.payments;
create policy payments_select_gym on public.payments
  for select to authenticated
  using (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  );

drop policy if exists payments_insert_gym on public.payments;
create policy payments_insert_gym on public.payments
  for insert to authenticated
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager')
  );
