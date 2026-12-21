-- 026_no_default_starter_plans.sql
-- Newly created gyms start with zero default membership plans so gym owners
-- add their own custom plans manually. Preserves the global 14-day Basic free
-- trial logic from 019_trial_assigns_basic_plan.sql and all existing saas_plans limits.

create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default false,
  p_phone_country_code text default '+91'::text,
  p_plan_slug text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_gym_id uuid;
  v_country text := coalesce(nullif(trim(p_phone_country_code), ''), '+91');
  v_plan public.saas_plans%rowtype;
  v_trial_enabled boolean := true;
  v_default_trial_days integer := 14;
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

  select coalesce(s.trial_enabled, true), greatest(coalesce(s.default_trial_days, 14), 1)
  into v_trial_enabled, v_default_trial_days
  from public.platform_settings s
  where s.id = 1
  limit 1;

  if not v_trial_enabled then
    raise exception '%-day free trial is currently disabled. Please contact support or purchase a plan.', v_default_trial_days;
  end if;

  -- Every 14-day free trial signup automatically receives the Basic plan.
  select * into v_plan
  from public.saas_plans
  where lower(slug) = 'basic'
  limit 1;

  if not found then
    select * into v_plan
    from public.saas_plans
    where active = true
      and monthly_price_paise > 0
    order by monthly_price_paise asc, sort_order asc
    limit 1;
  end if;

  if not found then
    select * into v_plan
    from public.saas_plans
    order by sort_order asc, created_at asc
    limit 1;
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.gyms (
    name,
    city,
    phone,
    phone_country_code,
    subscription_plan_id,
    subscription_status,
    trial_ends_at
  )
  values (
    trim(p_gym_name),
    coalesce(nullif(trim(p_city), ''), 'India'),
    p_phone,
    v_country,
    v_plan.id,
    'trialing',
    now() + make_interval(days => v_default_trial_days)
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

  -- Starter membership plans are intentionally NOT seeded; owners add their own.
  return v_gym_id;
end;
$$;

grant execute on function public.create_gym_workspace(text, text, text, text, boolean, text, text) to authenticated;

create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default false
)
returns uuid
language sql
security definer
set search_path to ''
as $$
  select public.create_gym_workspace(
    p_gym_name,
    p_city,
    p_phone,
    p_owner_name,
    false,
    '+91',
    null
  );
$$;

grant execute on function public.create_gym_workspace(text, text, text, text, boolean) to authenticated;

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

  -- Starter membership plans are intentionally NOT seeded; owners add their own.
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
