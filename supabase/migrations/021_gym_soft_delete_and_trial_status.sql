-- 021_gym_soft_delete_and_trial_status.sql
-- Adds non-destructive soft-delete (`archived_at`) for Platform Admin gym removal
-- so gyms disappear from display while keeping all database records intact,
-- and ensures expired 14-day trial accounts show as deactivated in snapshots.

alter table public.gyms
  add column if not exists archived_at timestamptz;

create or replace function public.super_admin_delete_gym(p_gym_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_gym public.gyms%rowtype;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;

  select * into v_gym from public.gyms where id = p_gym_id;
  if not found then
    raise exception 'Gym workspace not found';
  end if;

  -- Soft delete only: hide from Platform Admin display while keeping all DB records intact.
  update public.gyms
  set archived_at = now()
  where id = p_gym_id;

  perform private.log_platform_audit(
    'gym.removed_from_display',
    'gym',
    v_gym.id::text,
    v_gym.name,
    jsonb_build_object(
      'city', v_gym.city,
      'account_status', v_gym.account_status,
      'preserved_in_database', true
    )
  );
end;
$$;

create or replace function public.get_super_admin_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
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
      case
        when g.account_status = 'suspended' then 'suspended'
        when g.subscription_status = 'trialing'
             and g.trial_ends_at is not null
             and g.trial_ends_at <= now() then 'suspended'
        else g.account_status
      end as account_status,
      g.subscription_plan_id,
      coalesce(p.name, case when g.subscription_status = 'trialing' then 'Basic' else 'Free' end) as plan_name,
      coalesce(p.slug, case when g.subscription_status = 'trialing' then 'basic' else 'free' end) as plan_slug,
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
    where g.archived_at is null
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
