-- 027_enable_reports_on_basic.sql
-- Unlocks Operational Reports & Analytics on the Basic plan (and keeps it
-- enabled on Pro & Enterprise). Free remains locked. Does NOT alter any
-- max_members, max_trainers, max_branches, or prices configured by Super Admin.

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

-- Update ONLY the Basic plan feature list to advertise Reports & Analytics,
-- preserving existing max_members, max_trainers, max_branches, and prices.
update public.saas_plans
set features = jsonb_build_array(
      case when max_members is null then 'Unlimited members' else format('Up to %s members', max_members) end,
      case when max_trainers is null then 'Unlimited staff / trainer logins' else format('%s staff / trainer login%s', max_trainers, case when max_trainers = 1 then '' else 's' end) end,
      case when max_branches = 1 then '1 gym branch' else format('Up to %s gym branches', max_branches) end,
      'Manual reception attendance (desk check-in)',
      'Operational revenue reports & analytics',
      'Excel / CSV bulk member import',
      'INR payments ledger, dues & audit reversals',
      'A4 invoice PDF & Gmail receipt drafts',
      'Automated membership expiry tracking'
    ),
    updated_at = now()
where lower(slug) = 'basic';
