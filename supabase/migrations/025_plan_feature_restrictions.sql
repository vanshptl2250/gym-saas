-- 025_plan_feature_restrictions.sql
-- Sets real web-app feature flags per plan tier without modifying any existing
-- max_members, max_trainers, max_branches, or price values configured by Super Admin.
-- Also updates public.saas_plans.features text dynamically preserving current limits.

create or replace function public.gym_plan_slug(p_gym_id uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select lower(coalesce(p.slug, ''))
  from public.gyms g
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where g.id = p_gym_id
  limit 1;
$$;

grant execute on function public.gym_plan_slug(uuid) to anon, authenticated;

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
    'subscription_status', g.subscription_status,
    'trial_ends_at', g.trial_ends_at,
    'qr_attendance_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'custom_logo_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'whatsapp_broadcast_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'reports_enabled', lower(coalesce(p.slug, '')) in ('pro', 'enterprise'),
    'excel_import_enabled', lower(coalesce(p.slug, '')) in ('basic', 'pro', 'enterprise')
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.get_my_gym_plan_limits() to authenticated;

-- Update ONLY the feature descriptions (keeping max_members, max_trainers,
-- max_branches, and prices strictly untouched).
update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'Manual desk attendance',
      'Member profiles & expiry tracking',
      'Payments ledger & A4 invoice PDF receipts',
      'Gmail receipt & renewal email drafts'
    ),
    updated_at = now()
where lower(slug) = 'free';

update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'Manual reception attendance (desk check-in)',
      'Excel / CSV bulk member import',
      'INR payments ledger, dues & audit reversals',
      'A4 invoice PDF & Gmail receipt drafts',
      'Automated membership expiry tracking'
    ),
    updated_at = now()
where lower(slug) = 'basic';

update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'QR doorway attendance & trial visitor QR',
      'Custom gym logo on desk, invoices & QR',
      'WhatsApp broadcast & expiry reminders',
      'Operational revenue reports & analytics',
      'Excel / CSV bulk member import',
      'Priority support & role-based access'
    ),
    updated_at = now()
where lower(slug) = 'pro';

update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'Everything in Pro',
      'QR doorway attendance & trial visitor QR',
      'Custom gym logo on desk, invoices & QR',
      'WhatsApp broadcast & expiry reminders',
      'Operational revenue reports & analytics',
      'Dedicated SLA support & custom onboarding'
    ),
    updated_at = now()
where lower(slug) = 'enterprise';
