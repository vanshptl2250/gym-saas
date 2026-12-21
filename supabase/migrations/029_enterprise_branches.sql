-- 029_enterprise_branches.sql
-- Adds Enterprise multi-branch workspace provisioning so an Enterprise HQ gym
-- owner can create separate, fully isolated branch gym workspaces (up to
-- saas_plans.max_branches) with their own login email & password, reset branch
-- passwords, and enable/disable branch logins.
-- Does NOT alter any max_members, max_trainers, max_branches, or prices.

create extension if not exists pgcrypto;

alter table public.gyms
  add column if not exists parent_gym_id uuid references public.gyms(id) on delete set null;

create index if not exists idx_gyms_parent_gym_id
  on public.gyms(parent_gym_id)
  where parent_gym_id is not null;

-- Update plan-limits RPC to expose current_branches, branches_enabled, and is_child_branch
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
    'current_branches', 1 + (select count(*)::int from public.gyms b where b.parent_gym_id = g.id and b.archived_at is null),
    'subscription_status', g.subscription_status,
    'trial_ends_at', g.trial_ends_at,
    'qr_attendance_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'custom_logo_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'whatsapp_broadcast_enabled', lower(coalesce(p.slug, '')) = 'enterprise',
    'reports_enabled', lower(coalesce(p.slug, '')) in ('basic', 'pro', 'enterprise'),
    'excel_import_enabled', lower(coalesce(p.slug, '')) in ('basic', 'pro', 'enterprise'),
    'branches_enabled', lower(coalesce(p.slug, '')) = 'enterprise' and g.parent_gym_id is null,
    'is_child_branch', g.parent_gym_id is not null
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke all on function public.get_my_gym_plan_limits() from public, anon;
grant execute on function public.get_my_gym_plan_limits() to authenticated;

-- 1. List child branches for the caller's Enterprise HQ gym
create or replace function public.list_my_enterprise_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_gym_id uuid := (select public.current_gym_id());
  v_result jsonb;
begin
  if v_uid is null or v_gym_id is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) is distinct from 'owner' then
    raise exception 'Only the gym owner can view branch logins';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'gym_id', b.id,
        'name', b.name,
        'city', b.city,
        'phone', b.phone,
        'phone_country_code', coalesce(b.phone_country_code, '+91'),
        'account_status', coalesce(b.account_status, 'active'),
        'subscription_status', coalesce(b.subscription_status, 'active'),
        'member_count', (select count(*)::int from public.members m where m.gym_id = b.id),
        'staff_count', (select count(*)::int from public.user_profiles sp where sp.gym_id = b.id and sp.role <> 'owner' and sp.active = true),
        'owner_user_id', op.auth_user_id,
        'owner_name', coalesce(op.full_name, ''),
        'owner_email', coalesce(op.email, ''),
        'owner_active', coalesce(op.active, false),
        'created_at', b.created_at
      )
      order by b.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from public.gyms b
  left join lateral (
    select up.auth_user_id, up.full_name, up.email, up.active
    from public.user_profiles up
    where up.gym_id = b.id
      and up.role = 'owner'
    order by up.created_at asc
    limit 1
  ) op on true
  where b.parent_gym_id = v_gym_id
    and b.archived_at is null;

  return v_result;
end;
$$;

revoke all on function public.list_my_enterprise_branches() from public, anon;
grant execute on function public.list_my_enterprise_branches() to authenticated;

-- 2. Atomically create a new isolated Enterprise branch gym + owner login
create or replace function public.create_enterprise_branch(
  p_branch_name text,
  p_city text,
  p_phone text,
  p_phone_country_code text,
  p_owner_name text,
  p_owner_email text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_caller_uid uuid := auth.uid();
  v_parent_gym_id uuid := (select public.current_gym_id());
  v_parent_gym public.gyms%rowtype;
  v_plan public.saas_plans%rowtype;
  v_max_branches integer := 1;
  v_used_branches integer := 1;
  v_clean_name text := trim(coalesce(p_branch_name, ''));
  v_clean_city text := coalesce(nullif(trim(coalesce(p_city, '')), ''), 'India');
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_country text := coalesce(nullif(trim(coalesce(p_phone_country_code, '')), ''), '+91');
  v_clean_owner text := trim(coalesce(p_owner_name, ''));
  v_clean_email text := lower(trim(coalesce(p_owner_email, '')));
  v_ext_schema text;
  v_hash text;
  v_instance_id uuid;
  v_branch_user_id uuid := gen_random_uuid();
  v_branch_gym public.gyms%rowtype;
begin
  if v_caller_uid is null or v_parent_gym_id is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) is distinct from 'owner' then
    raise exception 'Only an active Enterprise gym owner can create branch logins';
  end if;

  select * into v_parent_gym
  from public.gyms
  where id = v_parent_gym_id;

  if not found then
    raise exception 'Parent gym workspace not found';
  end if;

  if v_parent_gym.parent_gym_id is not null then
    raise exception 'Branch workspaces cannot create sub-branches. Sign in to the main Enterprise HQ account.';
  end if;

  select * into v_plan
  from public.saas_plans
  where id = v_parent_gym.subscription_plan_id;

  if not found or lower(coalesce(v_plan.slug, '')) <> 'enterprise' then
    raise exception 'Multi-branch logins are available on the Enterprise plan only.';
  end if;

  v_max_branches := greatest(coalesce(v_plan.max_branches, 1), 1);
  select 1 + count(*)::int into v_used_branches
  from public.gyms b
  where b.parent_gym_id = v_parent_gym_id
    and b.archived_at is null;

  if v_used_branches >= v_max_branches then
    raise exception 'Branch limit reached (% / % branches on your Enterprise plan).', v_used_branches, v_max_branches;
  end if;

  if char_length(v_clean_name) < 2 then
    raise exception 'Enter branch name (at least 2 characters)';
  end if;
  if char_length(v_clean_phone) <> 10 then
    raise exception 'Enter a valid 10-digit branch phone number';
  end if;
  if v_country !~ '^\+[0-9]{1,4}$' then
    raise exception 'Invalid country dialing code';
  end if;
  if char_length(v_clean_owner) < 2 then
    raise exception 'Enter branch login full name (at least 2 characters)';
  end if;
  if v_clean_email = '' or v_clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address for the branch login';
  end if;
  if p_password is null or char_length(trim(p_password)) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  if exists (
    select 1 from auth.users u where lower(trim(coalesce(u.email, ''))) = v_clean_email
  ) then
    raise exception 'This email is already registered. Please use a unique email address for this branch login.';
  end if;

  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto'
  limit 1;

  if v_ext_schema is null then
    raise exception 'pgcrypto extension is required to hash branch passwords';
  end if;

  execute format(
    'select %I.crypt($1, %I.gen_salt($2))',
    v_ext_schema,
    v_ext_schema
  )
  using p_password, 'bf'
  into v_hash;

  select id into v_instance_id from auth.instances limit 1;
  if v_instance_id is null then
    v_instance_id := '00000000-0000-0000-0000-000000000000'::uuid;
  end if;

  -- Create isolated branch gym workspace (0 default membership plans per 026)
  insert into public.gyms (
    name,
    city,
    phone,
    phone_country_code,
    subscription_plan_id,
    subscription_status,
    billing_cycle,
    account_status,
    parent_gym_id
  )
  values (
    v_clean_name,
    v_clean_city,
    v_clean_phone,
    v_country,
    v_parent_gym.subscription_plan_id,
    'active',
    coalesce(v_parent_gym.billing_cycle, 'yearly'),
    'active',
    v_parent_gym_id
  )
  returning * into v_branch_gym;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    email_change_token_current,
    reauthentication_token,
    phone_change,
    phone_change_token,
    is_super_admin,
    is_sso_user,
    is_anonymous
  ) values (
    v_instance_id,
    v_branch_user_id,
    'authenticated',
    'authenticated',
    v_clean_email,
    v_hash,
    now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object(
      'full_name', v_clean_owner,
      'email', v_clean_email,
      'gym_id', v_branch_gym.id::text,
      'parent_gym_id', v_parent_gym_id::text,
      'email_verified', true,
      'phone_verified', false
    ),
    now(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    false,
    false,
    false
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    v_branch_user_id,
    jsonb_build_object(
      'sub', v_branch_user_id::text,
      'email', v_clean_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    v_branch_user_id::text,
    now(),
    now(),
    now()
  );

  insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
  values (v_branch_user_id, v_branch_gym.id, v_clean_owner, v_clean_email, 'owner', true);

  return jsonb_build_object(
    'gym_id', v_branch_gym.id,
    'name', v_branch_gym.name,
    'city', v_branch_gym.city,
    'phone', v_branch_gym.phone,
    'phone_country_code', coalesce(v_branch_gym.phone_country_code, '+91'),
    'account_status', coalesce(v_branch_gym.account_status, 'active'),
    'subscription_status', coalesce(v_branch_gym.subscription_status, 'active'),
    'member_count', 0,
    'staff_count', 0,
    'owner_user_id', v_branch_user_id,
    'owner_name', v_clean_owner,
    'owner_email', v_clean_email,
    'owner_active', true,
    'created_at', v_branch_gym.created_at
  );
end;
$$;

revoke all on function public.create_enterprise_branch(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_enterprise_branch(text, text, text, text, text, text, text) to authenticated;

-- 3. Reset a child branch owner login password directly (no email required)
create or replace function public.reset_enterprise_branch_password(
  p_branch_gym_id uuid,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_uid uuid := auth.uid();
  v_parent_gym_id uuid := (select public.current_gym_id());
  v_owner_uid uuid;
  v_ext_schema text;
  v_hash text;
begin
  if v_caller_uid is null or v_parent_gym_id is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) is distinct from 'owner' then
    raise exception 'Only an active Enterprise gym owner can reset branch passwords';
  end if;

  if p_new_password is null or char_length(trim(p_new_password)) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  select up.auth_user_id into v_owner_uid
  from public.gyms b
  join public.user_profiles up on up.gym_id = b.id and up.role = 'owner'
  where b.id = p_branch_gym_id
    and b.parent_gym_id = v_parent_gym_id
    and b.archived_at is null
  order by up.created_at asc
  limit 1;

  if v_owner_uid is null then
    raise exception 'Branch login not found under your Enterprise account';
  end if;

  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto'
  limit 1;

  if v_ext_schema is null then
    raise exception 'pgcrypto extension is required to hash passwords';
  end if;

  execute format(
    'select %I.crypt($1, %I.gen_salt($2))',
    v_ext_schema,
    v_ext_schema
  )
  using p_new_password, 'bf'
  into v_hash;

  update auth.users
  set encrypted_password = v_hash,
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = v_owner_uid;
end;
$$;

revoke all on function public.reset_enterprise_branch_password(uuid, text) from public, anon;
grant execute on function public.reset_enterprise_branch_password(uuid, text) to authenticated;

-- 4. Enable / Disable a child branch workspace and its owner login
create or replace function public.toggle_enterprise_branch_status(
  p_branch_gym_id uuid,
  p_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_uid uuid := auth.uid();
  v_parent_gym_id uuid := (select public.current_gym_id());
begin
  if v_caller_uid is null or v_parent_gym_id is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) is distinct from 'owner' then
    raise exception 'Only an active Enterprise gym owner can update branch status';
  end if;

  update public.gyms
  set account_status = case when p_active then 'active' else 'suspended' end
  where id = p_branch_gym_id
    and parent_gym_id = v_parent_gym_id
    and archived_at is null;

  if not found then
    raise exception 'Branch workspace not found under your Enterprise account';
  end if;

  update public.user_profiles
  set active = p_active
  where gym_id = p_branch_gym_id
    and role = 'owner';
end;
$$;

revoke all on function public.toggle_enterprise_branch_status(uuid, boolean) from public, anon;
grant execute on function public.toggle_enterprise_branch_status(uuid, boolean) to authenticated;
