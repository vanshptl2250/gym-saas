-- Gym OS — Full Admin Staff Management (Delete Non-Owner Staff Access)
-- Run this migration once in your Supabase SQL Editor.

grant delete on public.user_profiles to authenticated;

drop policy if exists profiles_delete_owner on public.user_profiles;
create policy profiles_delete_owner on public.user_profiles
  for delete to authenticated
  using (
    gym_id = (select public.current_gym_id())
    and (select public.current_user_role()) = 'owner'
    and auth_user_id <> (select auth.uid())
    and role <> 'owner'
  );
