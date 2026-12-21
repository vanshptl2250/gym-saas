-- 018_global_trial_toggle.sql
-- Adds a single global `trial_enabled` toggle to platform_settings so Super Admin
-- can turn the 14-day free trial ON/OFF from one button below Create Plan.

alter table public.platform_settings
  add column if not exists trial_enabled boolean not null default true;

create or replace function public.super_admin_update_settings(p_patch jsonb)
returns public.platform_settings
language plpgsql
security definer
set search_path to ''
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
      trial_enabled = coalesce((p_patch->>'trial_enabled')::boolean, trial_enabled),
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

create or replace function public.get_public_saas_catalog()
returns jsonb
language sql
stable
security definer
set search_path to ''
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
        'app_version', s.app_version,
        'trial_enabled', coalesce(s.trial_enabled, true),
        'default_trial_days', coalesce(s.default_trial_days, 14)
      )
      from public.platform_settings s
      where s.id = 1
      limit 1
    )
  );
$$;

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
  v_slug text := nullif(lower(trim(coalesce(p_plan_slug, ''))), '');
  v_plan public.saas_plans%rowtype;
  v_trial_enabled boolean := true;
  v_default_trial_days integer := 14;
  v_effective_trial_days integer;
  v_sub_status text;
  v_trial_ends timestamptz;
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

  if v_slug is not null then
    select * into v_plan
    from public.saas_plans
    where lower(slug) = v_slug
      and active = true
    limit 1;

    if not found then
      raise exception 'This plan is currently inactive. Please select an active plan or contact support.';
    end if;
  else
    select * into v_plan
    from public.saas_plans
    where active = true
      and (monthly_price_paise = 0 or trial_days > 0)
    order by
      case when monthly_price_paise = 0 then 0 else 1 end asc,
      sort_order asc,
      created_at asc
    limit 1;
  end if;

  v_effective_trial_days := case
    when v_plan.id is not null and v_plan.trial_days > 0 then v_plan.trial_days
    else v_default_trial_days
  end;

  v_sub_status := 'trialing';
  v_trial_ends := now() + make_interval(days => v_effective_trial_days);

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
    v_sub_status,
    v_trial_ends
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
