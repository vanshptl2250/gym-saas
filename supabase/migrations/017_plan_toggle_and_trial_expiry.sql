-- 017_plan_toggle_and_trial_expiry.sql
-- Enforces active plan checks during workspace creation, tracks trial_ends_at
-- from the selected SaaS plan, and automatically blocks gyms whose trial ended
-- without purchasing a plan.

create or replace function public.get_my_gym_access_status()
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select case
    when g.id is null then 'none'
    when up.active = false then 'user_disabled'
    when g.account_status = 'suspended' then 'suspended'
    when g.subscription_status = 'trialing'
         and g.trial_ends_at is not null
         and g.trial_ends_at <= now() then 'trial_expired'
    else g.account_status
  end
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.get_my_gym_access_status() to authenticated;

drop function if exists public.create_gym_workspace(text, text, text, text, boolean, text);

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

    if not found then
      raise exception 'Free trial and new account activation are currently disabled. Please contact support.';
    end if;
  end if;

  if v_plan.trial_days > 0 then
    v_sub_status := 'trialing';
    v_trial_ends := now() + make_interval(days => v_plan.trial_days);
  elsif v_plan.monthly_price_paise = 0 then
    v_sub_status := 'active';
    v_trial_ends := null;
  else
    v_sub_status := 'past_due';
    v_trial_ends := now();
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

grant execute on function public.create_gym_workspace(text, text, text, text, boolean, text, text) to authenticated;

-- Also update the legacy 5-arg overload so older clients cannot bypass active-plan checks.
create or replace function public.create_gym_workspace(
  p_gym_name text,
  p_city text,
  p_phone text,
  p_owner_name text,
  p_seed_starter_plans boolean default true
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
    p_seed_starter_plans,
    '+91',
    null
  );
$$;

-- Helper for scheduled cleanup or manual admin invocation to flip expired trial rows to suspended.
create or replace function public.deactivate_expired_trials()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_count integer;
begin
  update public.gyms
  set account_status = 'suspended'
  where account_status = 'active'
    and subscription_status = 'trialing'
    and trial_ends_at is not null
    and trial_ends_at <= now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.deactivate_expired_trials() from public, anon, authenticated;
