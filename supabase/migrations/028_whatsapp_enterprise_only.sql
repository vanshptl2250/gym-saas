-- 028_whatsapp_enterprise_only.sql
-- Restricts WhatsApp Broadcast & expiry reminders strictly to the Enterprise plan.
-- Keeps Reports & Analytics enabled on Basic, Pro & Enterprise (from 027).
-- Does NOT alter any max_members, max_trainers, max_branches, or prices.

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
    'whatsapp_broadcast_enabled', lower(coalesce(p.slug, '')) = 'enterprise',
    'reports_enabled', lower(coalesce(p.slug, '')) in ('basic', 'pro', 'enterprise'),
    'excel_import_enabled', lower(coalesce(p.slug, '')) in ('basic', 'pro', 'enterprise')
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

revoke all on function public.get_my_gym_plan_limits() from public, anon;
grant execute on function public.get_my_gym_plan_limits() to authenticated;

-- Update ONLY saas_plans.features text for Pro (removing WhatsApp broadcast)
-- while keeping max_members, max_trainers, max_branches, and prices untouched.
update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'QR doorway attendance & trial visitor QR',
      'Custom gym logo on desk, invoices & QR',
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
