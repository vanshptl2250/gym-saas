-- Gym OS — Least-Privilege Grants & Security Hardening
-- Applied to live Supabase project vpsqkqvkdofllkjdyzxv.

grant usage on schema public to authenticated;

revoke all on
  public.gyms,
  public.user_profiles,
  public.members,
  public.membership_plans,
  public.member_memberships,
  public.payments,
  public.attendance
from public, anon, authenticated;

grant select, update on public.gyms to authenticated;
grant select, update on public.user_profiles to authenticated;
grant select, insert, update on public.members to authenticated;
grant select, insert, update on public.membership_plans to authenticated;
grant select, insert, update on public.member_memberships to authenticated;
grant select, insert on public.payments to authenticated;
grant select, insert on public.attendance to authenticated;

create or replace function public.current_gym_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select up.gym_id
  from public.user_profiles up
  where up.auth_user_id = (select auth.uid())
    and up.active = true
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select up.role
  from public.user_profiles up
  where up.auth_user_id = (select auth.uid())
    and up.active = true
  limit 1;
$$;

create or replace function public.prevent_gym_id_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.gym_id is distinct from old.gym_id then
    raise exception 'gym_id is immutable';
  end if;
  return new;
end;
$$;

create or replace function public.block_payment_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Payments are immutable. Post an auditable reversal entry instead.';
end;
$$;

revoke all on function
  public.prevent_gym_id_mutation(),
  public.guard_user_profile_update(),
  public.before_member_write(),
  public.before_membership_insert(),
  public.before_payment_insert(),
  public.block_payment_mutation(),
  public.before_attendance_insert()
from public, anon, authenticated;

revoke all on function public.create_gym_workspace(text, text, text, text, boolean) from public, anon;
grant execute on function public.create_gym_workspace(text, text, text, text, boolean) to authenticated;

revoke all on function public.current_gym_id() from public, anon;
grant execute on function public.current_gym_id() to authenticated;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

alter policy profiles_select_gym on public.user_profiles
  using (auth_user_id = (select auth.uid()) or gym_id = (select public.current_gym_id()));

create index if not exists idx_attendance_member_gym on public.attendance(member_id, gym_id);
create index if not exists idx_attendance_recorded_by on public.attendance(recorded_by);
create index if not exists idx_member_memberships_plan_gym on public.member_memberships(plan_id, gym_id);
create index if not exists idx_payments_member_gym on public.payments(member_id, gym_id);
create index if not exists idx_payments_membership_gym on public.payments(membership_id, gym_id);
create index if not exists idx_payments_recorded_by on public.payments(recorded_by);
create index if not exists idx_payments_reverses_gym on public.payments(reverses_payment_id, gym_id);
