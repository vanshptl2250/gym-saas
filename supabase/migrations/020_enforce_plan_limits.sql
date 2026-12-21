-- 020_enforce_plan_limits.sql
-- Dynamically enforces saas_plans.max_members and saas_plans.max_trainers
-- in real time from public.saas_plans so changing limits in Platform Admin
-- instantly locks/unlocks member & staff creation with zero migrations.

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
    'current_members', (
      select count(*)::int
      from public.members m
      where m.gym_id = g.id
    ),
    'max_trainers', p.max_trainers,
    'current_trainers', (
      select count(*)::int
      from public.user_profiles s
      where s.gym_id = g.id
        and s.role <> 'owner'
        and s.active = true
    ),
    'max_branches', coalesce(p.max_branches, 1),
    'subscription_status', g.subscription_status,
    'trial_ends_at', g.trial_ends_at
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.get_my_gym_plan_limits() to authenticated;

-- Trigger: enforce max_members dynamically on member insert
create or replace function public.enforce_member_plan_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_plan_name text;
  v_max_members integer;
  v_current_count integer;
begin
  -- Serialize concurrent inserts for the same gym to prevent race overflows
  perform pg_advisory_xact_lock(hashtext('member_limit:' || new.gym_id::text));

  select p.name, p.max_members
  into v_plan_name, v_max_members
  from public.gyms g
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where g.id = new.gym_id;

  if v_max_members is null then
    return new;
  end if;

  select count(*)::int
  into v_current_count
  from public.members m
  where m.gym_id = new.gym_id;

  if v_current_count >= v_max_members then
    raise exception 'Member limit reached (% / %) for your % plan. Upgrade your plan or contact support to add more members.',
      v_current_count,
      v_max_members,
      coalesce(v_plan_name, 'current')
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_member_plan_limit on public.members;
create trigger trg_enforce_member_plan_limit
  before insert on public.members
  for each row
  execute function public.enforce_member_plan_limit();

-- Trigger: enforce max_trainers (non-owner active staff logins) dynamically
create or replace function public.enforce_staff_plan_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_plan_name text;
  v_max_trainers integer;
  v_current_count integer;
begin
  if new.role = 'owner' or new.active = false then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.role <> 'owner' and old.active = true and old.gym_id = new.gym_id then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('staff_limit:' || new.gym_id::text));

  select p.name, p.max_trainers
  into v_plan_name, v_max_trainers
  from public.gyms g
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where g.id = new.gym_id;

  if v_max_trainers is null then
    return new;
  end if;

  select count(*)::int
  into v_current_count
  from public.user_profiles u
  where u.gym_id = new.gym_id
    and u.role <> 'owner'
    and u.active = true
    and u.auth_user_id <> new.auth_user_id;

  if v_current_count >= v_max_trainers then
    raise exception 'Staff / trainer limit reached (% / %) for your % plan. Upgrade your plan or contact support to add more logins.',
      v_current_count,
      v_max_trainers,
      coalesce(v_plan_name, 'current')
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_staff_plan_limit on public.user_profiles;
create trigger trg_enforce_staff_plan_limit
  before insert or update of active, role, gym_id on public.user_profiles
  for each row
  execute function public.enforce_staff_plan_limit();
