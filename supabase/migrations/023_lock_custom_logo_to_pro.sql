-- 023_lock_custom_logo_to_pro.sql
-- Restricts custom gym logo upload/update strictly to Pro and Enterprise plans,
-- updates get_my_gym_plan_limits() with `custom_logo_enabled`, and updates
-- public.saas_plans.features so QR & Custom Logo perks are clearly listed.

create or replace function public.gym_has_custom_logo(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (
    select 1
    from public.gyms g
    join public.saas_plans p on p.id = g.subscription_plan_id
    where g.id = p_gym_id
      and lower(p.slug) in ('pro', 'enterprise')
  );
$$;

grant execute on function public.gym_has_custom_logo(uuid) to anon, authenticated;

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
    'qr_attendance_enabled', public.gym_has_qr_attendance(g.id),
    'custom_logo_enabled', public.gym_has_custom_logo(g.id)
  )
  from public.user_profiles up
  join public.gyms g on g.id = up.gym_id
  left join public.saas_plans p on p.id = g.subscription_plan_id
  where up.auth_user_id = (select auth.uid())
  limit 1;
$$;

grant execute on function public.get_my_gym_plan_limits() to authenticated;

create or replace function public.enforce_custom_logo_plan_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.logo_url is null or new.logo_url is not distinct from old.logo_url then
    return new;
  end if;

  if not public.gym_has_custom_logo(new.id) then
    raise exception 'Custom gym logo is available on Pro and Enterprise plans only. Upgrade your plan to upload a custom logo.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_custom_logo_plan_limit on public.gyms;
create trigger trg_enforce_custom_logo_plan_limit
  before update of logo_url on public.gyms
  for each row
  execute function public.enforce_custom_logo_plan_limit();

-- Tighten Storage bucket policies so Basic/Free owners cannot upload directly to gym-logos.
drop policy if exists "gym_logos_owner_insert" on storage.objects;
create policy "gym_logos_owner_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gym-logos'
    and exists (
      select 1 from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
        and public.gym_has_custom_logo(up.gym_id)
    )
  );

drop policy if exists "gym_logos_owner_update" on storage.objects;
create policy "gym_logos_owner_update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'gym-logos'
    and exists (
      select 1 from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
        and public.gym_has_custom_logo(up.gym_id)
    )
  )
  with check (
    bucket_id = 'gym-logos'
    and exists (
      select 1 from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
        and public.gym_has_custom_logo(up.gym_id)
    )
  );

-- Update saas_plans feature lists to clearly advertise QR Attendance & Custom Gym Logo.
update public.saas_plans
set features = '["Up to 50 active members","1 trainer & 1 desk login","Manual desk attendance","Basic member profiles"]'::jsonb,
    updated_at = now()
where lower(slug) = 'free';

update public.saas_plans
set features = '["Up to 300 members","3 staff / trainer logins","Manual reception attendance","Exact INR receipt & dues tracking","Automated expiry lifecycle & Excel import"]'::jsonb,
    updated_at = now()
where lower(slug) = 'basic';

update public.saas_plans
set features = '["Unlimited members","Up to 5 trainers & role access","QR doorway attendance","Custom gym logo on desk, invoices & QR","Multi-branch readiness (up to 3 branches)","Full revenue analytics, reports & priority support"]'::jsonb,
    updated_at = now()
where lower(slug) = 'pro';

update public.saas_plans
set features = '["Unlimited members & trainers","QR doorway attendance","Custom gym logo on desk, invoices & QR","Up to 3 gym branches","Custom onboarding & audit trails","Dedicated SLA support & custom agreements"]'::jsonb,
    updated_at = now()
where lower(slug) = 'enterprise';
