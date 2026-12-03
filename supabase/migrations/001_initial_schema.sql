-- Gym OS — Initial Multi-Tenant Schema & Row Level Security
-- Target: Supabase PostgreSQL 15+
-- Run this migration once in the Supabase SQL Editor (or via psql) before switching
-- the app from Demo Mode to live Supabase mode.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Core Tenant & Staff Tables
-- ============================================================================

create table if not exists public.gyms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2),
  city text not null default 'India',
  phone text not null check (phone ~ '^[0-9]{10}$'),
  phone_country_code text not null default '+91' check (phone_country_code ~ '^\+[0-9]{1,4}$'),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  currency text not null default 'INR' check (currency = 'INR'),
  duplicate_checkin_rule text not null default 'block_same_day'
    check (duplicate_checkin_rule in ('block_same_day', 'allow_with_note')),
  next_member_seq integer not null default 1 check (next_member_seq >= 1),
  next_receipt_seq integer not null default 1 check (next_receipt_seq >= 1),
  created_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  gym_id uuid not null references public.gyms(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  email text not null,
  role text not null check (role in ('owner', 'manager', 'receptionist', 'trainer')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_profiles_gym_id on public.user_profiles(gym_id);

-- ============================================================================
-- 2. Security Helper Functions (Server-Derived Tenant Membership)
-- ============================================================================

create or replace function public.current_gym_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select up.gym_id
  from public.user_profiles up
  where up.auth_user_id = auth.uid()
    and up.active = true
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select up.role
  from public.user_profiles up
  where up.auth_user_id = auth.uid()
    and up.active = true
  limit 1;
$$;

revoke all on function public.current_gym_id() from public;
grant execute on function public.current_gym_id() to authenticated;

revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated;

-- ============================================================================
-- 3. Domain Tables (All Scoped by gym_id + Composite Same-Tenant FKs)
-- ============================================================================

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_code text not null,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  phone_country_code text not null default '+91' check (phone_country_code ~ '^\+[0-9]{1,4}$'),
  email text,
  date_of_birth date,
  joined_at date not null default ((now() at time zone 'Asia/Kolkata')::date),
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, gym_id),
  unique (gym_id, member_code),
  unique (gym_id, phone)
);

create index if not exists idx_members_gym_id on public.members(gym_id);

create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  name text not null check (char_length(trim(name)) >= 2),
  duration_days integer not null check (duration_days >= 1 and duration_days <= 1825),
  price_paise bigint not null check (price_paise >= 0),
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, gym_id)
);

create index if not exists idx_plans_gym_id on public.membership_plans(gym_id);

create table if not exists public.member_memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id uuid not null,
  plan_id uuid not null,
  plan_name_snapshot text not null,
  plan_price_paise bigint not null check (plan_price_paise >= 0),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null default 'active' check (status in ('active', 'expired', 'upcoming', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (id, gym_id),
  foreign key (member_id, gym_id) references public.members(id, gym_id) on delete restrict,
  foreign key (plan_id, gym_id) references public.membership_plans(id, gym_id) on delete restrict
);

create index if not exists idx_member_memberships_gym_member
  on public.member_memberships(gym_id, member_id, start_date desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id uuid not null,
  membership_id uuid,
  receipt_number text not null,
  entry_type text not null check (entry_type in ('payment', 'reversal')),
  reverses_payment_id uuid,
  amount_paise bigint not null check (amount_paise <> 0),
  payment_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  method text not null check (method in ('cash', 'upi', 'card', 'bank_transfer')),
  reference text not null default '',
  notes text not null default '',
  is_gateway_verified boolean not null default false check (is_gateway_verified = false),
  recorded_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (id, gym_id),
  unique (gym_id, receipt_number),
  foreign key (member_id, gym_id) references public.members(id, gym_id) on delete restrict,
  foreign key (membership_id, gym_id) references public.member_memberships(id, gym_id) on delete restrict,
  foreign key (reverses_payment_id, gym_id) references public.payments(id, gym_id) on delete restrict,
  constraint payments_entry_type_consistency check (
    (entry_type = 'payment' and amount_paise > 0 and reverses_payment_id is null)
    or
    (entry_type = 'reversal' and amount_paise < 0 and reverses_payment_id is not null and char_length(trim(notes)) >= 4)
  )
);

create unique index if not exists idx_payments_single_reversal
  on public.payments(reverses_payment_id)
  where reverses_payment_id is not null;

create index if not exists idx_payments_gym_date
  on public.payments(gym_id, payment_date desc, created_at desc);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null default public.current_gym_id() references public.gyms(id) on delete cascade,
  member_id uuid not null,
  checked_in_at timestamptz not null default now(),
  checkin_date_ist date not null default ((now() at time zone 'Asia/Kolkata')::date),
  recorded_by uuid not null default auth.uid() references auth.users(id),
  note text not null default '',
  foreign key (member_id, gym_id) references public.members(id, gym_id) on delete restrict
);

create index if not exists idx_attendance_gym_date
  on public.attendance(gym_id, checkin_date_ist desc, checked_in_at desc);

-- ============================================================================
-- 4. Server-Side Triggers & Business Rule Enforcement
-- ============================================================================

-- Prevent changing gym_id on updates across all tenant tables
create or replace function public.prevent_gym_id_mutation()
returns trigger
language plpgsql
as $$
begin
  if new.gym_id is distinct from old.gym_id then
    raise exception 'gym_id is immutable';
  end if;
  return new;
end;
$$;

-- Prevent non-owners from escalating their own role or gym_id
create or replace function public.guard_user_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.gym_id is distinct from old.gym_id or new.auth_user_id is distinct from old.auth_user_id then
    raise exception 'Tenant mapping cannot be modified';
  end if;
  if public.current_user_role() <> 'owner' then
    raise exception 'Only gym owners can modify staff profiles';
  end if;
  return new;
end;
$$;

create trigger trg_user_profiles_guard
  before update on public.user_profiles
  for each row execute function public.guard_user_profile_update();

-- Auto-assign member_code & updated_at on members
create or replace function public.before_member_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  seq_num integer;
begin
  if tg_op = 'INSERT' then
    if new.member_code is null or trim(new.member_code) = '' or new.member_code = 'AUTO' then
      update public.gyms
      set next_member_seq = next_member_seq + 1
      where id = new.gym_id
      returning next_member_seq - 1 into seq_num;

      new.member_code := seq_num::text;
    end if;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_members_before_insert
  before insert on public.members
  for each row execute function public.before_member_write();

create trigger trg_members_before_update
  before update on public.members
  for each row execute function public.prevent_gym_id_mutation();

-- Server-side membership snapshot & inclusive expiry calculation
create or replace function public.before_membership_insert()
returns trigger
language plpgsql
security definer
set search_path = public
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
  return new;
end;
$$;

create trigger trg_member_memberships_before_insert
  before insert on public.member_memberships
  for each row execute function public.before_membership_insert();

create trigger trg_member_memberships_no_tenant_move
  before update on public.member_memberships
  for each row execute function public.prevent_gym_id_mutation();

-- Financial immutability + server-side reversal & receipt generation on payments
create or replace function public.before_payment_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orig public.payments%rowtype;
  v_seq integer;
  v_year text;
begin
  new.recorded_by := auth.uid();
  new.is_gateway_verified := false;
  new.created_at := now();

  if new.entry_type = 'reversal' then
    if public.current_user_role() <> 'owner' then
      raise exception 'Only a gym owner can post payment reversals';
    end if;

    select * into v_orig
    from public.payments
    where id = new.reverses_payment_id and gym_id = new.gym_id;

    if not found then
      raise exception 'Original payment not found in this gym';
    end if;

    if v_orig.entry_type <> 'payment' then
      raise exception 'A reversal entry cannot be reversed again';
    end if;

    new.member_id := v_orig.member_id;
    new.membership_id := v_orig.membership_id;
    new.method := v_orig.method;
    new.amount_paise := -v_orig.amount_paise;
    new.payment_date := (now() at time zone 'Asia/Kolkata')::date;
    new.reference := 'REV-' || v_orig.receipt_number;
    new.receipt_number := 'REV-' || replace(v_orig.receipt_number, 'RCP-', '');
    if new.notes !~* '^Audit reversal:' then
      new.notes := 'Audit reversal: ' || trim(new.notes);
    end if;
    return new;
  end if;

  if new.receipt_number is null or trim(new.receipt_number) = '' or new.receipt_number = 'AUTO' then
    update public.gyms
    set next_receipt_seq = next_receipt_seq + 1
    where id = new.gym_id
    returning next_receipt_seq - 1 into v_seq;

    v_year := to_char(new.payment_date, 'YYYY');
    new.receipt_number := 'RCP-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  end if;

  return new;
end;
$$;

create trigger trg_payments_before_insert
  before insert on public.payments
  for each row execute function public.before_payment_insert();

create or replace function public.block_payment_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Payments are immutable. Post an auditable reversal entry instead.';
end;
$$;

create trigger trg_payments_immutable_update
  before update on public.payments
  for each row execute function public.block_payment_mutation();

create trigger trg_payments_immutable_delete
  before delete on public.payments
  for each row execute function public.block_payment_mutation();

-- Duplicate same-day check-in guard on attendance
create or replace function public.before_attendance_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rule text;
  v_status text;
  v_exists boolean;
begin
  new.recorded_by := auth.uid();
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

  select duplicate_checkin_rule into v_rule
  from public.gyms
  where id = new.gym_id;

  if v_rule = 'block_same_day' then
    select exists(
      select 1
      from public.attendance a
      where a.gym_id = new.gym_id
        and a.member_id = new.member_id
        and a.checkin_date_ist = new.checkin_date_ist
    ) into v_exists;

    if v_exists then
      raise exception 'Member is already checked in today (%).', new.checkin_date_ist;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_attendance_before_insert
  before insert on public.attendance
  for each row execute function public.before_attendance_insert();

-- ============================================================================
-- 5. Onboarding RPC for Newly Authenticated Gym Owners
-- ============================================================================

create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_gym_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if exists(select 1 from public.user_profiles where auth_user_id = v_uid) then
    raise exception 'User already belongs to a gym workspace';
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.gyms (name, city, phone)
  values (
    trim(p_gym_name),
    coalesce(nullif(trim(p_city), ''), 'India'),
    p_phone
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

revoke all on function public.create_gym_workspace(text, text, text, text, boolean) from public;
grant execute on function public.create_gym_workspace(text, text, text, text, boolean) to authenticated;

-- ============================================================================
-- 6. Strict Row Level Security Policies on Every Tenant Table
-- ============================================================================

alter table public.gyms enable row level security;
alter table public.user_profiles enable row level security;
alter table public.members enable row level security;
alter table public.membership_plans enable row level security;
alter table public.member_memberships enable row level security;
alter table public.payments enable row level security;
alter table public.attendance enable row level security;

-- gyms
drop policy if exists gyms_select_own on public.gyms;
create policy gyms_select_own on public.gyms
  for select to authenticated
  using (id = public.current_gym_id());

drop policy if exists gyms_update_owner on public.gyms;
create policy gyms_update_owner on public.gyms
  for update to authenticated
  using (id = public.current_gym_id() and public.current_user_role() = 'owner')
  with check (id = public.current_gym_id() and public.current_user_role() = 'owner');

-- user_profiles
drop policy if exists profiles_select_gym on public.user_profiles;
create policy profiles_select_gym on public.user_profiles
  for select to authenticated
  using (auth_user_id = auth.uid() or gym_id = public.current_gym_id());

drop policy if exists profiles_update_owner on public.user_profiles;
create policy profiles_update_owner on public.user_profiles
  for update to authenticated
  using (gym_id = public.current_gym_id() and public.current_user_role() = 'owner')
  with check (gym_id = public.current_gym_id() and public.current_user_role() = 'owner');

-- members
drop policy if exists members_select_gym on public.members;
create policy members_select_gym on public.members
  for select to authenticated
  using (gym_id = public.current_gym_id());

drop policy if exists members_insert_gym on public.members;
create policy members_insert_gym on public.members
  for insert to authenticated
  with check (gym_id = public.current_gym_id());

drop policy if exists members_update_gym on public.members;
create policy members_update_gym on public.members
  for update to authenticated
  using (gym_id = public.current_gym_id())
  with check (gym_id = public.current_gym_id());

-- membership_plans
drop policy if exists plans_select_gym on public.membership_plans;
create policy plans_select_gym on public.membership_plans
  for select to authenticated
  using (gym_id = public.current_gym_id());

drop policy if exists plans_insert_owner on public.membership_plans;
create policy plans_insert_owner on public.membership_plans
  for insert to authenticated
  with check (gym_id = public.current_gym_id() and public.current_user_role() = 'owner');

drop policy if exists plans_update_owner on public.membership_plans;
create policy plans_update_owner on public.membership_plans
  for update to authenticated
  using (gym_id = public.current_gym_id() and public.current_user_role() = 'owner')
  with check (gym_id = public.current_gym_id() and public.current_user_role() = 'owner');

-- member_memberships
drop policy if exists memberships_select_gym on public.member_memberships;
create policy memberships_select_gym on public.member_memberships
  for select to authenticated
  using (gym_id = public.current_gym_id());

drop policy if exists memberships_insert_gym on public.member_memberships;
create policy memberships_insert_gym on public.member_memberships
  for insert to authenticated
  with check (gym_id = public.current_gym_id());

drop policy if exists memberships_update_owner on public.member_memberships;
create policy memberships_update_owner on public.member_memberships
  for update to authenticated
  using (gym_id = public.current_gym_id() and public.current_user_role() = 'owner')
  with check (gym_id = public.current_gym_id() and public.current_user_role() = 'owner');

-- payments (append-only: no update/delete policies)
drop policy if exists payments_select_gym on public.payments;
create policy payments_select_gym on public.payments
  for select to authenticated
  using (gym_id = public.current_gym_id());

drop policy if exists payments_insert_gym on public.payments;
create policy payments_insert_gym on public.payments
  for insert to authenticated
  with check (gym_id = public.current_gym_id());

-- attendance (append-only: no update/delete policies)
drop policy if exists attendance_select_gym on public.attendance;
create policy attendance_select_gym on public.attendance
  for select to authenticated
  using (gym_id = public.current_gym_id());

drop policy if exists attendance_insert_gym on public.attendance;
create policy attendance_insert_gym on public.attendance
  for insert to authenticated
  with check (gym_id = public.current_gym_id());

-- ============================================================================
-- 7. Least-Privilege Schema & Table Grants
-- ============================================================================

grant usage on schema public to authenticated;

revoke all on
  public.gyms,
  public.user_profiles,
  public.members,
  public.membership_plans,
  public.member_memberships,
  public.payments,
  public.attendance
from anon, public;

grant select, update on public.gyms to authenticated;
grant select, update on public.user_profiles to authenticated;
grant select, insert, update on public.members to authenticated;
grant select, insert, update on public.membership_plans to authenticated;
grant select, insert, update on public.member_memberships to authenticated;
grant select, insert on public.payments to authenticated;
grant select, insert on public.attendance to authenticated;

