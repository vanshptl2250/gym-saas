-- Gym OS — Multi-Tenant SaaS Platform Plans, Super Admin Panel, Billing, Support, Notifications & Audit Logs
-- Run this migration once in your Supabase SQL Editor.
-- Note: To grant initial Super Admin access without hardcoded passwords, run the bootstrap snippet
-- at the bottom of this file after registering your real admin email via Authentication.

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. Private Security Schema & Platform Admins Registry
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.platform_admins (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  email text not null,
  role text not null check (role in ('super_admin', 'platform_staff')),
  active boolean not null default true,
  two_factor_enforced boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_platform_admins_role_active
  on public.platform_admins (role, active);

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.auth_user_id = (select auth.uid())
      and pa.active = true
  );
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.auth_user_id = (select auth.uid())
      and pa.active = true
      and pa.role = 'super_admin'
  );
$$;

revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;
revoke all on function private.is_super_admin() from public, anon;
grant execute on function private.is_super_admin() to authenticated;

-- ============================================================================
-- 2. Configurable SaaS Subscription Plans
-- ============================================================================

create table if not exists public.saas_plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(trim(name)) >= 2),
  tagline text not null default '',
  monthly_price_paise bigint not null check (monthly_price_paise >= 0),
  yearly_price_paise bigint not null check (yearly_price_paise >= 0),
  trial_days integer not null default 14 check (trial_days >= 0 and trial_days <= 365),
  max_members integer check (max_members is null or max_members >= 1),
  max_trainers integer check (max_trainers is null or max_trainers >= 1),
  max_branches integer not null default 1 check (max_branches >= 1),
  features jsonb not null default '[]'::jsonb,
  highlighted boolean not null default false,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saas_plans_active_sort
  on public.saas_plans (active, sort_order);

insert into public.saas_plans (
  slug, name, tagline, monthly_price_paise, yearly_price_paise,
  trial_days, max_members, max_trainers, max_branches, features, highlighted, sort_order, active
)
values
  (
    'free',
    'Free',
    'Get started replacing paper registers at one reception desk.',
    0,
    0,
    0,
    50,
    1,
    1,
    '["Up to 50 active members", "1 trainer & 1 desk login", "Daily attendance & QR poster", "Basic member profiles"]'::jsonb,
    false,
    1,
    true
  ),
  (
    'basic',
    'Basic',
    'Essential daily operations, billing ledger & expiry reminders.',
    149900,
    1499000,
    14,
    300,
    5,
    1,
    '["Up to 300 members", "5 staff / trainer logins", "Exact INR receipt & dues tracking", "Automated expiry lifecycle & Excel import"]'::jsonb,
    false,
    2,
    true
  ),
  (
    'pro',
    'Pro',
    'Complete command center for growing fitness clubs.',
    349900,
    3499000,
    14,
    null,
    20,
    3,
    '["Unlimited members", "Up to 20 trainers & role access", "Multi-branch readiness (up to 3 branches)", "Full revenue analytics, reports & priority support"]'::jsonb,
    true,
    3,
    true
  ),
  (
    'enterprise',
    'Enterprise',
    'Custom scale, multi-branch groups & dedicated onboarding.',
    799900,
    7999000,
    30,
    null,
    null,
    25,
    '["Unlimited members & trainers", "Up to 25 gym branches", "Custom onboarding & audit trails", "Dedicated SLA support & custom agreements"]'::jsonb,
    false,
    4,
    true
  )
on conflict (slug) do nothing;

-- ============================================================================
-- 3. Extend Gym Tenants With SaaS Subscription & Account Status
-- ============================================================================

alter table public.gyms
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active', 'suspended')),
  add column if not exists subscription_plan_id uuid references public.saas_plans(id) on delete set null,
  add column if not exists subscription_status text not null default 'trialing'
    check (subscription_status in ('trialing', 'active', 'past_due', 'cancelled')),
  add column if not exists billing_cycle text not null default 'monthly'
    check (billing_cycle in ('monthly', 'yearly')),
  add column if not exists trial_ends_at timestamptz,
  add column if not exists subscription_renews_at timestamptz;

create index if not exists idx_gyms_subscription_plan_id on public.gyms(subscription_plan_id);
create index if not exists idx_gyms_account_status on public.gyms(account_status);

update public.gyms g
set subscription_plan_id = (select id from public.saas_plans where slug = 'free' limit 1),
    trial_ends_at = coalesce(g.trial_ends_at, g.created_at + interval '14 days')
where g.subscription_plan_id is null;

-- Enforce server-side workspace suspension inside current_gym_id()
create or replace function public.current_gym_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select up.gym_id
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  where up.auth_user_id = (select auth.uid())
    and up.active = true
    and g.account_status = 'active'
  limit 1;
$$;

-- Allow both gym owners and active platform super admins to update user_profiles safely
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
  if not (select private.is_super_admin()) and (select public.current_user_role()) <> 'owner' then
    raise exception 'Only gym owners or platform super admins can modify staff profiles';
  end if;
  if new.auth_user_id = (select auth.uid()) and (not new.active or (old.role = 'owner' and new.role <> 'owner')) then
    raise exception 'Owner cannot disable or demote their own admin profile';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_user_profile_update() from public, anon, authenticated;

-- ============================================================================
-- 4. Platform Billing, Support Tickets, Notifications, Audit Logs & Settings
-- ============================================================================

create table if not exists public.platform_billing_transactions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  plan_id uuid references public.saas_plans(id) on delete set null,
  transaction_ref text not null,
  invoice_number text not null,
  amount_paise bigint not null check (amount_paise >= 0),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  payment_method text not null default 'manual_upi' check (payment_method in ('upi', 'bank_transfer', 'card', 'cash', 'gateway', 'manual_upi')),
  status text not null check (status in ('succeeded', 'pending', 'failed', 'refunded')),
  is_gateway_verified boolean not null default false,
  notes text not null default '',
  paid_at timestamptz not null default now(),
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_pbt_gym_id on public.platform_billing_transactions(gym_id);
create index if not exists idx_pbt_plan_id on public.platform_billing_transactions(plan_id);
create index if not exists idx_pbt_status_paid_at on public.platform_billing_transactions(status, paid_at desc);
create index if not exists idx_pbt_recorded_by on public.platform_billing_transactions(recorded_by_user_id);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  gym_id uuid references public.gyms(id) on delete set null,
  requester_name text not null check (char_length(trim(requester_name)) >= 2),
  requester_email text not null check (requester_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  subject text not null check (char_length(trim(subject)) >= 3),
  message text not null check (char_length(trim(message)) >= 5),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting', 'resolved')),
  assigned_to_user_id uuid references auth.users(id) on delete set null,
  replies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_gym_id on public.support_tickets(gym_id);
create index if not exists idx_support_tickets_assigned_to on public.support_tickets(assigned_to_user_id);
create index if not exists idx_support_tickets_status_priority on public.support_tickets(status, priority, created_at desc);

create table if not exists public.platform_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) >= 2),
  body text not null check (char_length(trim(body)) >= 2),
  category text not null default 'announcement'
    check (category in ('announcement', 'payment_alert', 'renewal_reminder', 'registration_alert', 'maintenance')),
  audience_type text not null default 'all_gyms'
    check (audience_type in ('all_gyms', 'selected_gyms', 'plan_tier')),
  target_gym_ids uuid[] not null default '{}',
  target_plan_id uuid references public.saas_plans(id) on delete set null,
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_platform_notifications_target_plan on public.platform_notifications(target_plan_id);
create index if not exists idx_platform_notifications_created_by on public.platform_notifications(created_by_user_id);
create index if not exists idx_platform_notifications_created_at on public.platform_notifications(created_at desc);

create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references auth.users(id) on delete set null,
  admin_name text not null,
  admin_email text not null,
  action text not null,
  target_type text not null,
  target_id text not null default '',
  target_label text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_admin_user on public.platform_audit_logs(admin_user_id);
create index if not exists idx_audit_logs_created_at on public.platform_audit_logs(created_at desc);

create or replace function private.prevent_audit_log_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Platform audit logs are append-only and cannot be modified or deleted';
end;
$$;

drop trigger if exists trg_platform_audit_logs_no_update on public.platform_audit_logs;
create trigger trg_platform_audit_logs_no_update
  before update on public.platform_audit_logs
  for each row execute function private.prevent_audit_log_mutation();

drop trigger if exists trg_platform_audit_logs_no_delete on public.platform_audit_logs;
create trigger trg_platform_audit_logs_no_delete
  before delete on public.platform_audit_logs
  for each row execute function private.prevent_audit_log_mutation();

create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  platform_name text not null default 'GYM OS',
  support_email text not null default 'support@gymos.in',
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  default_trial_days integer not null default 14 check (default_trial_days >= 0 and default_trial_days <= 90),
  grace_period_days integer not null default 7 check (grace_period_days >= 0 and grace_period_days <= 60),
  auto_renew_enabled boolean not null default true,
  enforce_strong_passwords boolean not null default true,
  session_timeout_minutes integer not null default 480 check (session_timeout_minutes >= 15 and session_timeout_minutes <= 10080),
  require_admin_2fa boolean not null default false,
  maintenance_mode boolean not null default false,
  platform_status text not null default 'operational' check (platform_status in ('operational', 'degraded', 'maintenance')),
  app_version text not null default '1.0.0',
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id)
values (1)
on conflict (id) do nothing;

-- ============================================================================
-- 5. Enable RLS & Principle of Least Privilege Policies & Grants
-- ============================================================================

alter table public.platform_admins enable row level security;
alter table public.saas_plans enable row level security;
alter table public.platform_billing_transactions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.platform_notifications enable row level security;
alter table public.platform_audit_logs enable row level security;
alter table public.platform_settings enable row level security;

revoke all on
  public.platform_admins,
  public.saas_plans,
  public.platform_billing_transactions,
  public.support_tickets,
  public.platform_notifications,
  public.platform_audit_logs,
  public.platform_settings
from public, anon, authenticated;

grant select on public.saas_plans to anon, authenticated;
grant insert, update on public.saas_plans to authenticated;

grant select, insert, update on public.platform_admins to authenticated;
grant select, insert, update on public.platform_billing_transactions to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
grant select, insert on public.platform_notifications to authenticated;
grant select, insert on public.platform_audit_logs to authenticated;
grant select, update on public.platform_settings to authenticated;

-- platform_admins policies
drop policy if exists pa_select_self_or_admin on public.platform_admins;
create policy pa_select_self_or_admin on public.platform_admins
  for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select private.is_platform_admin()));

drop policy if exists pa_insert_super_admin on public.platform_admins;
create policy pa_insert_super_admin on public.platform_admins
  for insert to authenticated
  with check ((select private.is_super_admin()));

drop policy if exists pa_update_super_admin on public.platform_admins;
create policy pa_update_super_admin on public.platform_admins
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- saas_plans policies
drop policy if exists saas_plans_public_read on public.saas_plans;
create policy saas_plans_public_read on public.saas_plans
  for select to anon, authenticated
  using (active = true or (select private.is_platform_admin()));

drop policy if exists saas_plans_admin_write on public.saas_plans;
create policy saas_plans_admin_write on public.saas_plans
  for insert to authenticated
  with check ((select private.is_super_admin()));

drop policy if exists saas_plans_admin_update on public.saas_plans;
create policy saas_plans_admin_update on public.saas_plans
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- platform_billing_transactions policies
drop policy if exists pbt_admin_or_own_gym_select on public.platform_billing_transactions;
create policy pbt_admin_or_own_gym_select on public.platform_billing_transactions
  for select to authenticated
  using ((select private.is_platform_admin()) or (gym_id = (select public.current_gym_id()) and (select public.current_user_role()) = 'owner'));

drop policy if exists pbt_admin_insert on public.platform_billing_transactions;
create policy pbt_admin_insert on public.platform_billing_transactions
  for insert to authenticated
  with check ((select private.is_super_admin()));

drop policy if exists pbt_admin_update on public.platform_billing_transactions;
create policy pbt_admin_update on public.platform_billing_transactions
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- support_tickets policies
drop policy if exists tickets_select_admin_or_gym on public.support_tickets;
create policy tickets_select_admin_or_gym on public.support_tickets
  for select to authenticated
  using ((select private.is_platform_admin()) or (gym_id is not null and gym_id = (select public.current_gym_id())));

drop policy if exists tickets_insert_auth_gym on public.support_tickets;
create policy tickets_insert_auth_gym on public.support_tickets
  for insert to authenticated
  with check ((select private.is_platform_admin()) or (gym_id is not null and gym_id = (select public.current_gym_id())));

drop policy if exists tickets_update_admin on public.support_tickets;
create policy tickets_update_admin on public.support_tickets
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));

-- platform_notifications policies
drop policy if exists notif_select_admin_or_target on public.platform_notifications;
create policy notif_select_admin_or_target on public.platform_notifications
  for select to authenticated
  using (
    (select private.is_platform_admin())
    or audience_type = 'all_gyms'
    or (select public.current_gym_id()) = any(target_gym_ids)
    or (
      audience_type = 'plan_tier'
      and target_plan_id is not null
      and exists (
        select 1 from public.gyms g
        where g.id = (select public.current_gym_id())
          and g.subscription_plan_id = target_plan_id
      )
    )
  );

drop policy if exists notif_insert_admin on public.platform_notifications;
create policy notif_insert_admin on public.platform_notifications
  for insert to authenticated
  with check ((select private.is_platform_admin()));

-- platform_audit_logs policies (append-only)
drop policy if exists audit_logs_admin_select on public.platform_audit_logs;
create policy audit_logs_admin_select on public.platform_audit_logs
  for select to authenticated
  using ((select private.is_platform_admin()));

drop policy if exists audit_logs_admin_insert on public.platform_audit_logs;
create policy audit_logs_admin_insert on public.platform_audit_logs
  for insert to authenticated
  with check ((select private.is_platform_admin()));

-- platform_settings policies
drop policy if exists psettings_admin_select on public.platform_settings;
create policy psettings_admin_select on public.platform_settings
  for select to authenticated
  using ((select private.is_platform_admin()));

drop policy if exists psettings_super_admin_update on public.platform_settings;
create policy psettings_super_admin_update on public.platform_settings
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- ============================================================================
-- 6. Public & Super Admin RPCs (Server-Enforced Authorization)
-- ============================================================================

create or replace function private.log_platform_audit(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_target_label text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin public.platform_admins%rowtype;
begin
  if v_uid is null then
    return;
  end if;
  select * into v_admin from public.platform_admins where auth_user_id = v_uid limit 1;
  insert into public.platform_audit_logs (
    admin_user_id, admin_name, admin_email, action, target_type, target_id, target_label, details
  )
  values (
    v_uid,
    coalesce(v_admin.full_name, 'Platform Admin'),
    coalesce(v_admin.email, ''),
    p_action,
    p_target_type,
    coalesce(p_target_id, ''),
    coalesce(p_target_label, ''),
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

create or replace function public.get_public_saas_catalog()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'plans',
    coalesce(
      (
        select jsonb_agg(to_jsonb(p) order by p.sort_order asc, p.monthly_price_paise asc)
        from public.saas_plans p
        where p.active = true
      ),
      '[]'::jsonb
    ),
    'branding',
    (
      select jsonb_build_object(
        'platform_name', s.platform_name,
        'support_email', s.support_email,
        'currency', s.currency,
        'maintenance_mode', s.maintenance_mode,
        'platform_status', s.platform_status,
        'app_version', s.app_version
      )
      from public.platform_settings s
      where s.id = 1
      limit 1
    )
  );
$$;

revoke all on function public.get_public_saas_catalog() from public;
grant execute on function public.get_public_saas_catalog() to anon, authenticated;

create or replace function public.get_platform_admin_me()
returns public.platform_admins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin public.platform_admins%rowtype;
begin
  if v_uid is null then
    return null;
  end if;

  select * into v_admin
  from public.platform_admins pa
  where pa.auth_user_id = v_uid
    and pa.active = true
  limit 1;

  if not found then
    return null;
  end if;

  update public.platform_admins
  set last_login_at = now(), updated_at = now()
  where auth_user_id = v_uid
    and (last_login_at is null or last_login_at < now() - interval '1 hour');

  return v_admin;
end;
$$;

revoke all on function public.get_platform_admin_me() from public, anon;
grant execute on function public.get_platform_admin_me() to authenticated;

create or replace function public.get_my_gym_access_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when g.id is null then 'none'
    when up.active = false then 'user_disabled'
    else g.account_status
  end
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke all on function public.get_my_gym_access_status() from public, anon;
grant execute on function public.get_my_gym_access_status() to authenticated;

create or replace function public.submit_contact_inquiry(
  p_name text,
  p_email text,
  p_subject text,
  p_message text,
  p_priority text default 'medium'
)
returns public.support_tickets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_subject text := trim(coalesce(p_subject, ''));
  v_message text := trim(coalesce(p_message, ''));
  v_priority text := lower(trim(coalesce(p_priority, 'medium')));
  v_gym_id uuid := (select public.current_gym_id());
  v_ticket_num text;
  v_created public.support_tickets%rowtype;
begin
  if char_length(v_name) < 2 then
    raise exception 'Enter your name (minimum 2 characters)';
  end if;
  if v_email = '' or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if char_length(v_subject) < 3 then
    raise exception 'Enter a brief subject';
  end if;
  if char_length(v_message) < 5 then
    raise exception 'Please describe how we can help';
  end if;
  if v_priority not in ('low', 'medium', 'high', 'urgent') then
    v_priority := 'medium';
  end if;

  v_ticket_num := 'TKT-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.support_tickets (
    ticket_number, gym_id, requester_name, requester_email, subject, message, priority, status
  )
  values (
    v_ticket_num, v_gym_id, v_name, v_email, v_subject, v_message, v_priority, 'open'
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.submit_contact_inquiry(text, text, text, text, text) from public;
grant execute on function public.submit_contact_inquiry(text, text, text, text, text) to anon, authenticated;

create or replace function public.get_super_admin_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_gyms jsonb;
  v_plans jsonb;
  v_tx jsonb;
  v_users jsonb;
  v_admins jsonb;
  v_tickets jsonb;
  v_notifications jsonb;
  v_audit_logs jsonb;
  v_settings jsonb;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'Super Admin access required';
  end if;

  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  into v_gyms
  from (
    select
      g.id,
      g.name,
      g.city,
      g.phone,
      g.phone_country_code,
      g.account_status,
      g.subscription_plan_id,
      coalesce(p.name, 'Free') as plan_name,
      coalesce(p.slug, 'free') as plan_slug,
      coalesce(p.monthly_price_paise, 0) as plan_monthly_paise,
      coalesce(p.yearly_price_paise, 0) as plan_yearly_paise,
      g.subscription_status,
      g.billing_cycle,
      g.trial_ends_at,
      g.subscription_renews_at,
      g.created_at,
      owner_prof.auth_user_id as owner_user_id,
      coalesce(owner_prof.full_name, 'Unassigned Owner') as owner_name,
      coalesce(owner_prof.email, '') as owner_email,
      (select count(*)::int from public.members m where m.gym_id = g.id) as member_count,
      (select count(*)::int from public.members m where m.gym_id = g.id and m.status = 'active') as active_member_count,
      (select count(*)::int from public.user_profiles up where up.gym_id = g.id) as staff_count
    from public.gyms g
    left join public.saas_plans p on p.id = g.subscription_plan_id
    left join lateral (
      select up.auth_user_id, up.full_name, up.email
      from public.user_profiles up
      where up.gym_id = g.id
      order by (up.role = 'owner') desc, up.created_at asc
      limit 1
    ) owner_prof on true
  ) q;

  select coalesce(jsonb_agg(to_jsonb(p) order by p.sort_order asc, p.monthly_price_paise asc), '[]'::jsonb)
  into v_plans
  from public.saas_plans p;

  select coalesce(jsonb_agg(row_to_json(t) order by t.paid_at desc), '[]'::jsonb)
  into v_tx
  from (
    select
      tx.id,
      tx.gym_id,
      g.name as gym_name,
      tx.plan_id,
      coalesce(p.name, 'Custom') as plan_name,
      tx.transaction_ref,
      tx.invoice_number,
      tx.amount_paise,
      tx.billing_cycle,
      tx.payment_method,
      tx.status,
      tx.is_gateway_verified,
      tx.notes,
      tx.paid_at,
      tx.created_at
    from public.platform_billing_transactions tx
    join public.gyms g on g.id = tx.gym_id
    left join public.saas_plans p on p.id = tx.plan_id
  ) t;

  select coalesce(jsonb_agg(row_to_json(u) order by u.created_at desc), '[]'::jsonb)
  into v_users
  from (
    select
      up.auth_user_id,
      up.gym_id,
      g.name as gym_name,
      up.full_name,
      up.email,
      up.role,
      up.active,
      up.created_at
    from public.user_profiles up
    join public.gyms g on g.id = up.gym_id
  ) u;

  select coalesce(jsonb_agg(to_jsonb(pa) order by pa.created_at desc), '[]'::jsonb)
  into v_admins
  from public.platform_admins pa;

  select coalesce(jsonb_agg(row_to_json(s) order by s.created_at desc), '[]'::jsonb)
  into v_tickets
  from (
    select
      st.*,
      g.name as gym_name
    from public.support_tickets st
    left join public.gyms g on g.id = st.gym_id
  ) s;

  select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at desc), '[]'::jsonb)
  into v_notifications
  from public.platform_notifications n;

  select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc), '[]'::jsonb)
  into v_audit_logs
  from (
    select * from public.platform_audit_logs order by created_at desc limit 200
  ) a;

  select to_jsonb(s) into v_settings from public.platform_settings s where s.id = 1 limit 1;

  return jsonb_build_object(
    'gyms', v_gyms,
    'plans', v_plans,
    'transactions', v_tx,
    'gym_users', v_users,
    'platform_admins', v_admins,
    'tickets', v_tickets,
    'notifications', v_notifications,
    'audit_logs', v_audit_logs,
    'settings', v_settings
  );
end;
$$;

revoke all on function public.get_super_admin_snapshot() from public, anon;
grant execute on function public.get_super_admin_snapshot() to authenticated;

create or replace function public.super_admin_update_gym(
  p_gym_id uuid,
  p_name text,
  p_city text,
  p_account_status text,
  p_subscription_plan_id uuid,
  p_subscription_status text,
  p_billing_cycle text
)
returns public.gyms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.gyms%rowtype;
  v_after public.gyms%rowtype;
  v_plan_name text;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;

  select * into v_before from public.gyms where id = p_gym_id;
  if not found then
    raise exception 'Gym workspace not found';
  end if;

  update public.gyms
  set name = trim(coalesce(nullif(p_name, ''), v_before.name)),
      city = trim(coalesce(nullif(p_city, ''), v_before.city)),
      account_status = case when p_account_status in ('active', 'suspended') then p_account_status else v_before.account_status end,
      subscription_plan_id = coalesce(p_subscription_plan_id, v_before.subscription_plan_id),
      subscription_status = case when p_subscription_status in ('trialing', 'active', 'past_due', 'cancelled') then p_subscription_status else v_before.subscription_status end,
      billing_cycle = case when p_billing_cycle in ('monthly', 'yearly') then p_billing_cycle else v_before.billing_cycle end
  where id = p_gym_id
  returning * into v_after;

  select name into v_plan_name from public.saas_plans where id = v_after.subscription_plan_id;

  perform private.log_platform_audit(
    case
      when v_before.account_status <> v_after.account_status and v_after.account_status = 'suspended' then 'gym.suspended'
      when v_before.account_status <> v_after.account_status and v_after.account_status = 'active' then 'gym.reactivated'
      when v_before.subscription_plan_id is distinct from v_after.subscription_plan_id or v_before.subscription_status <> v_after.subscription_status then 'subscription.modified'
      else 'gym.updated'
    end,
    'gym',
    v_after.id::text,
    v_after.name,
    jsonb_build_object(
      'account_status', v_after.account_status,
      'subscription_plan', coalesce(v_plan_name, 'None'),
      'subscription_status', v_after.subscription_status,
      'billing_cycle', v_after.billing_cycle
    )
  );

  return v_after;
end;
$$;

revoke all on function public.super_admin_update_gym(uuid, text, text, text, uuid, text, text) from public, anon;
grant execute on function public.super_admin_update_gym(uuid, text, text, text, uuid, text, text) to authenticated;

create or replace function public.super_admin_create_gym(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_phone_country_code text,
  p_owner_name text,
  p_owner_email text,
  p_owner_user_id uuid,
  p_plan_id uuid,
  p_subscription_status text default 'active',
  p_billing_cycle text default 'monthly'
)
returns public.gyms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym public.gyms%rowtype;
  v_country text := coalesce(nullif(trim(p_phone_country_code), ''), '+91');
  v_plan_id uuid := p_plan_id;
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_clean_email text := lower(trim(coalesce(p_owner_email, '')));
  v_owner_uid uuid := p_owner_user_id;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if char_length(trim(coalesce(p_gym_name, ''))) < 2 then
    raise exception 'Enter a gym name (minimum 2 characters)';
  end if;
  if char_length(v_clean_phone) <> 10 then
    raise exception 'Enter a valid 10-digit contact phone number';
  end if;
  if char_length(trim(coalesce(p_owner_name, ''))) < 2 then
    raise exception 'Enter owner full name';
  end if;

  if v_plan_id is null then
    select id into v_plan_id from public.saas_plans where slug = 'free' limit 1;
  end if;

  if v_owner_uid is null and v_clean_email <> '' then
    select id into v_owner_uid from auth.users where lower(trim(email)) = v_clean_email limit 1;
  end if;

  if v_owner_uid is not null then
    if exists (select 1 from public.user_profiles where auth_user_id = v_owner_uid) then
      raise exception 'This auth user already belongs to another gym workspace';
    end if;
  end if;

  insert into public.gyms (
    name, city, phone, phone_country_code, subscription_plan_id,
    subscription_status, billing_cycle, account_status, trial_ends_at
  )
  values (
    trim(p_gym_name),
    coalesce(nullif(trim(p_city), ''), 'India'),
    v_clean_phone,
    v_country,
    v_plan_id,
    case when p_subscription_status in ('trialing', 'active', 'past_due', 'cancelled') then p_subscription_status else 'active' end,
    case when p_billing_cycle in ('monthly', 'yearly') then p_billing_cycle else 'monthly' end,
    'active',
    now() + interval '14 days'
  )
  returning * into v_gym;

  if v_owner_uid is not null then
    insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
    values (v_owner_uid, v_gym.id, trim(p_owner_name), v_clean_email, 'owner', true);
  end if;

  insert into public.membership_plans (gym_id, name, duration_days, price_paise, description, active)
  values
    (v_gym.id, 'Monthly Floor Access', 30, 250000, 'Full strength & cardio access for 30 days.', true),
    (v_gym.id, 'Quarterly Transformation', 90, 650000, '90-day floor access + initial assessment.', true),
    (v_gym.id, 'Annual Founders', 365, 1999900, '365-day all-hours access.', true);

  perform private.log_platform_audit(
    'gym.created',
    'gym',
    v_gym.id::text,
    v_gym.name,
    jsonb_build_object('owner_email', v_clean_email, 'city', v_gym.city, 'subscription_status', v_gym.subscription_status)
  );

  return v_gym;
end;
$$;

revoke all on function public.super_admin_create_gym(text, text, text, text, text, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.super_admin_create_gym(text, text, text, text, text, text, uuid, uuid, text, text) to authenticated;

create or replace function public.super_admin_upsert_plan(
  p_plan_id uuid,
  p_slug text,
  p_name text,
  p_tagline text,
  p_monthly_price_paise bigint,
  p_yearly_price_paise bigint,
  p_trial_days integer,
  p_max_members integer,
  p_max_trainers integer,
  p_max_branches integer,
  p_features jsonb,
  p_highlighted boolean,
  p_sort_order integer,
  p_active boolean
)
returns public.saas_plans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan public.saas_plans%rowtype;
  v_clean_slug text := lower(regexp_replace(trim(coalesce(p_slug, '')), '[^a-z0-9-]+', '-', 'g'));
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if v_clean_slug = '' then
    raise exception 'Plan slug is required';
  end if;

  if p_plan_id is null then
    insert into public.saas_plans (
      slug, name, tagline, monthly_price_paise, yearly_price_paise, trial_days,
      max_members, max_trainers, max_branches, features, highlighted, sort_order, active
    )
    values (
      v_clean_slug, trim(p_name), trim(coalesce(p_tagline, '')), greatest(p_monthly_price_paise, 0),
      greatest(p_yearly_price_paise, 0), greatest(coalesce(p_trial_days, 14), 0),
      p_max_members, p_max_trainers, greatest(coalesce(p_max_branches, 1), 1),
      coalesce(p_features, '[]'::jsonb), coalesce(p_highlighted, false),
      coalesce(p_sort_order, 10), coalesce(p_active, true)
    )
    returning * into v_plan;

    perform private.log_platform_audit('plan.created', 'saas_plan', v_plan.id::text, v_plan.name, jsonb_build_object('monthly_paise', v_plan.monthly_price_paise));
  else
    update public.saas_plans
    set slug = v_clean_slug,
        name = trim(p_name),
        tagline = trim(coalesce(p_tagline, '')),
        monthly_price_paise = greatest(p_monthly_price_paise, 0),
        yearly_price_paise = greatest(p_yearly_price_paise, 0),
        trial_days = greatest(coalesce(p_trial_days, 14), 0),
        max_members = p_max_members,
        max_trainers = p_max_trainers,
        max_branches = greatest(coalesce(p_max_branches, 1), 1),
        features = coalesce(p_features, '[]'::jsonb),
        highlighted = coalesce(p_highlighted, false),
        sort_order = coalesce(p_sort_order, sort_order),
        active = coalesce(p_active, active),
        updated_at = now()
    where id = p_plan_id
    returning * into v_plan;

    if not found then
      raise exception 'Subscription plan not found';
    end if;

    perform private.log_platform_audit('plan.updated', 'saas_plan', v_plan.id::text, v_plan.name, jsonb_build_object('active', v_plan.active, 'monthly_paise', v_plan.monthly_price_paise));
  end if;

  return v_plan;
end;
$$;

revoke all on function public.super_admin_upsert_plan(uuid, text, text, text, bigint, bigint, integer, integer, integer, integer, jsonb, boolean, integer, boolean) from public, anon;
grant execute on function public.super_admin_upsert_plan(uuid, text, text, text, bigint, bigint, integer, integer, integer, integer, jsonb, boolean, integer, boolean) to authenticated;

create or replace function public.super_admin_record_transaction(
  p_gym_id uuid,
  p_plan_id uuid,
  p_amount_paise bigint,
  p_billing_cycle text,
  p_payment_method text,
  p_status text,
  p_notes text default ''
)
returns public.platform_billing_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tx public.platform_billing_transactions%rowtype;
  v_gym_name text;
  v_ref text;
  v_inv text;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;

  select name into v_gym_name from public.gyms where id = p_gym_id;
  if not found then
    raise exception 'Target gym not found';
  end if;

  v_ref := 'TXN-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_inv := 'INV-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMM') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.platform_billing_transactions (
    gym_id, plan_id, transaction_ref, invoice_number, amount_paise, billing_cycle,
    payment_method, status, is_gateway_verified, notes, paid_at, recorded_by_user_id
  )
  values (
    p_gym_id,
    p_plan_id,
    v_ref,
    v_inv,
    greatest(coalesce(p_amount_paise, 0), 0),
    case when p_billing_cycle in ('monthly', 'yearly') then p_billing_cycle else 'monthly' end,
    case when p_payment_method in ('upi', 'bank_transfer', 'card', 'cash', 'gateway', 'manual_upi') then p_payment_method else 'manual_upi' end,
    case when p_status in ('succeeded', 'pending', 'failed', 'refunded') then p_status else 'pending' end,
    false,
    trim(coalesce(p_notes, '')),
    now(),
    (select auth.uid())
  )
  returning * into v_tx;

  perform private.log_platform_audit(
    'billing.recorded',
    'transaction',
    v_tx.id::text,
    v_gym_name,
    jsonb_build_object('invoice_number', v_tx.invoice_number, 'amount_paise', v_tx.amount_paise, 'status', v_tx.status, 'is_gateway_verified', v_tx.is_gateway_verified)
  );

  return v_tx;
end;
$$;

revoke all on function public.super_admin_record_transaction(uuid, uuid, bigint, text, text, text, text) from public, anon;
grant execute on function public.super_admin_record_transaction(uuid, uuid, bigint, text, text, text, text) to authenticated;

create or replace function public.super_admin_update_transaction_status(
  p_transaction_id uuid,
  p_status text
)
returns public.platform_billing_transactions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tx public.platform_billing_transactions%rowtype;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if p_status not in ('succeeded', 'pending', 'failed', 'refunded') then
    raise exception 'Invalid transaction status';
  end if;

  update public.platform_billing_transactions
  set status = p_status
  where id = p_transaction_id
  returning * into v_tx;

  if not found then
    raise exception 'Transaction not found';
  end if;

  perform private.log_platform_audit(
    'billing.status_changed',
    'transaction',
    v_tx.id::text,
    v_tx.invoice_number,
    jsonb_build_object('status', v_tx.status)
  );

  return v_tx;
end;
$$;

revoke all on function public.super_admin_update_transaction_status(uuid, text) from public, anon;
grant execute on function public.super_admin_update_transaction_status(uuid, text) to authenticated;

create or replace function public.super_admin_manage_user(
  p_kind text,
  p_auth_user_id uuid,
  p_full_name text,
  p_role text,
  p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_uid uuid := (select auth.uid());
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if char_length(v_clean_name) < 2 then
    raise exception 'Enter full name (minimum 2 characters)';
  end if;
  if p_auth_user_id = v_uid and (not p_active or (p_kind = 'platform_admin' and p_role <> 'super_admin')) then
    raise exception 'You cannot deactivate or demote your own Super Admin account';
  end if;

  if p_kind = 'platform_admin' then
    if p_role not in ('super_admin', 'platform_staff') then
      raise exception 'Invalid platform admin role';
    end if;
    update public.platform_admins
    set full_name = v_clean_name, role = p_role, active = coalesce(p_active, active), updated_at = now()
    where auth_user_id = p_auth_user_id;
    if not found then
      raise exception 'Platform administrator not found';
    end if;
  else
    if p_role not in ('owner', 'manager', 'receptionist', 'trainer') then
      raise exception 'Invalid gym role';
    end if;
    update public.user_profiles
    set full_name = v_clean_name, role = p_role, active = coalesce(p_active, active)
    where auth_user_id = p_auth_user_id;
    if not found then
      raise exception 'Gym user profile not found';
    end if;
  end if;

  perform private.log_platform_audit(
    'user.updated',
    p_kind,
    p_auth_user_id::text,
    v_clean_name,
    jsonb_build_object('role', p_role, 'active', p_active)
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.super_admin_manage_user(text, uuid, text, text, boolean) from public, anon;
grant execute on function public.super_admin_manage_user(text, uuid, text, text, boolean) to authenticated;

create or replace function public.super_admin_reset_user_password(
  p_target_user_id uuid,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ext_schema text;
  v_hash text;
  v_email text;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if p_target_user_id = (select auth.uid()) then
    raise exception 'Use your account settings for your own password';
  end if;
  if p_new_password is null or char_length(trim(p_new_password)) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto'
  limit 1;

  if v_ext_schema is null then
    raise exception 'pgcrypto extension not available';
  end if;

  execute format('select %I.crypt($1, %I.gen_salt($2))', v_ext_schema, v_ext_schema)
  using p_new_password, 'bf'
  into v_hash;

  update auth.users
  set encrypted_password = v_hash,
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = p_target_user_id
  returning email into v_email;

  if not found then
    raise exception 'Auth user account not found';
  end if;

  perform private.log_platform_audit(
    'user.password_reset',
    'auth_user',
    p_target_user_id::text,
    coalesce(v_email, p_target_user_id::text),
    '{}'::jsonb
  );
end;
$$;

revoke all on function public.super_admin_reset_user_password(uuid, text) from public, anon;
grant execute on function public.super_admin_reset_user_password(uuid, text) to authenticated;

create or replace function public.super_admin_promote_admin(
  p_email text,
  p_full_name text,
  p_role text default 'platform_staff'
)
returns public.platform_admins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_auth_id uuid;
  v_admin public.platform_admins%rowtype;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;
  if p_role not in ('super_admin', 'platform_staff') then
    raise exception 'Invalid admin role';
  end if;

  select id into v_auth_id from auth.users where lower(trim(email)) = v_clean_email limit 1;
  if not found then
    raise exception 'No registered user found for email %. Have them register an account first.', v_clean_email;
  end if;

  insert into public.platform_admins (auth_user_id, full_name, email, role, active)
  values (v_auth_id, coalesce(nullif(v_clean_name, ''), v_clean_email), v_clean_email, p_role, true)
  on conflict (auth_user_id) do update
  set full_name = excluded.full_name,
      role = excluded.role,
      active = true,
      updated_at = now()
  returning * into v_admin;

  perform private.log_platform_audit('admin.assigned', 'platform_admin', v_admin.auth_user_id::text, v_admin.email, jsonb_build_object('role', v_admin.role));
  return v_admin;
end;
$$;

revoke all on function public.super_admin_promote_admin(text, text, text) from public, anon;
grant execute on function public.super_admin_promote_admin(text, text, text) to authenticated;

create or replace function public.super_admin_manage_ticket(
  p_ticket_id uuid,
  p_status text,
  p_priority text,
  p_assigned_to uuid,
  p_reply_text text default null
)
returns public.support_tickets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin public.platform_admins%rowtype;
  v_existing public.support_tickets%rowtype;
  v_replies jsonb;
  v_updated public.support_tickets%rowtype;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'Platform admin privileges required';
  end if;

  select * into v_admin from public.platform_admins where auth_user_id = v_uid limit 1;
  select * into v_existing from public.support_tickets where id = p_ticket_id;
  if not found then
    raise exception 'Support ticket not found';
  end if;

  v_replies := v_existing.replies;
  if p_reply_text is not null and trim(p_reply_text) <> '' then
    v_replies := v_replies || jsonb_build_array(
      jsonb_build_object(
        'id', gen_random_uuid()::text,
        'author_name', coalesce(v_admin.full_name, 'Platform Support'),
        'author_email', coalesce(v_admin.email, ''),
        'body', trim(p_reply_text),
        'created_at', now()
      )
    );
  end if;

  update public.support_tickets
  set status = case when p_status in ('open', 'in_progress', 'waiting', 'resolved') then p_status else v_existing.status end,
      priority = case when p_priority in ('low', 'medium', 'high', 'urgent') then p_priority else v_existing.priority end,
      assigned_to_user_id = p_assigned_to,
      replies = v_replies,
      updated_at = now()
  where id = p_ticket_id
  returning * into v_updated;

  perform private.log_platform_audit('ticket.updated', 'support_ticket', v_updated.id::text, v_updated.ticket_number, jsonb_build_object('status', v_updated.status, 'priority', v_updated.priority));
  return v_updated;
end;
$$;

revoke all on function public.super_admin_manage_ticket(uuid, text, text, uuid, text) from public, anon;
grant execute on function public.super_admin_manage_ticket(uuid, text, text, uuid, text) to authenticated;

create or replace function public.super_admin_send_notification(
  p_title text,
  p_body text,
  p_category text,
  p_audience_type text,
  p_target_gym_ids uuid[],
  p_target_plan_id uuid
)
returns public.platform_notifications
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notif public.platform_notifications%rowtype;
begin
  if not (select private.is_platform_admin()) then
    raise exception 'Platform admin privileges required';
  end if;

  insert into public.platform_notifications (
    title, body, category, audience_type, target_gym_ids, target_plan_id, created_by_user_id
  )
  values (
    trim(p_title),
    trim(p_body),
    case when p_category in ('announcement', 'payment_alert', 'renewal_reminder', 'registration_alert', 'maintenance') then p_category else 'announcement' end,
    case when p_audience_type in ('all_gyms', 'selected_gyms', 'plan_tier') then p_audience_type else 'all_gyms' end,
    coalesce(p_target_gym_ids, '{}'),
    p_target_plan_id,
    (select auth.uid())
  )
  returning * into v_notif;

  perform private.log_platform_audit('notification.sent', 'notification', v_notif.id::text, v_notif.title, jsonb_build_object('audience_type', v_notif.audience_type, 'category', v_notif.category));
  return v_notif;
end;
$$;

revoke all on function public.super_admin_send_notification(text, text, text, text, uuid[], uuid) from public, anon;
grant execute on function public.super_admin_send_notification(text, text, text, text, uuid[], uuid) to authenticated;

create or replace function public.super_admin_update_settings(
  p_patch jsonb
)
returns public.platform_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.platform_settings%rowtype;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;

  update public.platform_settings
  set platform_name = coalesce(nullif(trim(p_patch->>'platform_name'), ''), platform_name),
      support_email = coalesce(nullif(lower(trim(p_patch->>'support_email')), ''), support_email),
      currency = coalesce(nullif(trim(p_patch->>'currency'), ''), currency),
      timezone = coalesce(nullif(trim(p_patch->>'timezone'), ''), timezone),
      default_trial_days = coalesce((p_patch->>'default_trial_days')::int, default_trial_days),
      grace_period_days = coalesce((p_patch->>'grace_period_days')::int, grace_period_days),
      auto_renew_enabled = coalesce((p_patch->>'auto_renew_enabled')::boolean, auto_renew_enabled),
      enforce_strong_passwords = coalesce((p_patch->>'enforce_strong_passwords')::boolean, enforce_strong_passwords),
      session_timeout_minutes = coalesce((p_patch->>'session_timeout_minutes')::int, session_timeout_minutes),
      require_admin_2fa = coalesce((p_patch->>'require_admin_2fa')::boolean, require_admin_2fa),
      maintenance_mode = coalesce((p_patch->>'maintenance_mode')::boolean, maintenance_mode),
      platform_status = case when p_patch->>'platform_status' in ('operational', 'degraded', 'maintenance') then p_patch->>'platform_status' else platform_status end,
      app_version = coalesce(nullif(trim(p_patch->>'app_version'), ''), app_version),
      updated_at = now()
  where id = 1
  returning * into v_settings;

  perform private.log_platform_audit('settings.updated', 'platform_settings', '1', v_settings.platform_name, coalesce(p_patch, '{}'::jsonb));
  return v_settings;
end;
$$;

revoke all on function public.super_admin_update_settings(jsonb) from public, anon;
grant execute on function public.super_admin_update_settings(jsonb) to authenticated;

-- ============================================================================
-- BOOTSTRAP INSTRUCTIONS (NO INSECURE DEFAULT CREDENTIALS):
-- 1. In Supabase Dashboard -> Authentication -> Users -> Add user, create your
--    administrator email + password and turn ON "Auto Confirm User".
-- 2. Run this once in Supabase SQL Editor with that exact email:
--
--    insert into public.platform_admins (auth_user_id, full_name, email, role, active)
--    select id, coalesce(raw_user_meta_data->>'full_name', 'Platform Owner'), email, 'super_admin', true
--    from auth.users
--    where lower(email) = lower('YOUR_REAL_ADMIN_EMAIL@example.com')
--    on conflict (auth_user_id) do update set role = 'super_admin', active = true;
-- ============================================================================
