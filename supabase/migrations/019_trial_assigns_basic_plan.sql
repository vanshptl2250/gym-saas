-- 019_trial_assigns_basic_plan.sql
-- Ensures every gym owner who starts the global 14-day free trial automatically
-- receives the Basic plan for `default_trial_days` (14 days), ignoring per-plan trial_days.

create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default true,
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
