-- Gym OS — Admin Staff Profile & Login Email Editing
-- Run this migration once in your Supabase SQL Editor.
-- Allows a Gym Owner to edit a non-owner staff member's full name, role, and login email
-- while keeping auth.users, auth.identities, and public.user_profiles synchronized.

create or replace function public.update_staff_profile(
  p_staff_user_id uuid,
  p_full_name text,
  p_role text,
  p_email text default null
)
returns public.user_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_uid uuid := auth.uid();
  v_gym_id uuid := (select public.current_gym_id());
  v_target public.user_profiles%rowtype;
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_clean_role text := lower(trim(coalesce(p_role, '')));
  v_clean_email text;
  v_old_email text;
  v_updated public.user_profiles%rowtype;
begin
  if v_owner_uid is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) <> 'owner' or v_gym_id is null then
    raise exception 'Only an active gym owner can edit staff profiles';
  end if;

  if p_staff_user_id is null or p_staff_user_id = v_owner_uid then
    raise exception 'Use your account settings to edit your own owner profile';
  end if;

  select * into v_target
  from public.user_profiles up
  where up.auth_user_id = p_staff_user_id
    and up.gym_id = v_gym_id
  limit 1;

  if not found then
    raise exception 'Staff account not found for this gym';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Gym owner profiles cannot be edited from staff management';
  end if;

  if char_length(v_clean_name) < 2 then
    raise exception 'Enter staff full name (at least 2 characters)';
  end if;

  if v_clean_role = '' then
    v_clean_role := v_target.role;
  end if;

  if v_clean_role not in ('manager', 'receptionist', 'trainer') then
    raise exception 'Invalid staff role: %', p_role;
  end if;

  v_old_email := lower(trim(coalesce(v_target.email, '')));
  v_clean_email := lower(trim(coalesce(nullif(trim(coalesce(p_email, '')), ''), v_old_email)));

  if v_clean_email = '' or v_clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address for the staff login';
  end if;

  if v_clean_email <> v_old_email then
    if exists (
      select 1
      from auth.users u
      where lower(trim(coalesce(u.email, ''))) = v_clean_email
        and u.id <> p_staff_user_id
    ) or exists (
      select 1
      from public.user_profiles up
      where lower(trim(coalesce(up.email, ''))) = v_clean_email
        and up.auth_user_id <> p_staff_user_id
    ) then
      raise exception 'An account with this email already exists. Use a different email.';
    end if;

    update auth.users
    set email = v_clean_email,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        raw_user_meta_data = case
          when raw_user_meta_data ? 'email' then
            jsonb_set(raw_user_meta_data, '{email}', to_jsonb(v_clean_email), true)
          else raw_user_meta_data
        end,
        updated_at = now()
    where id = p_staff_user_id;

    if not found then
      raise exception 'Authentication account was not found for this staff user';
    end if;

    update auth.identities
    set identity_data = jsonb_set(
          coalesce(identity_data, '{}'::jsonb),
          '{email}',
          to_jsonb(v_clean_email),
          true
        ),
        provider_id = case
          when lower(coalesce(provider_id, '')) = v_old_email then v_clean_email
          else provider_id
        end,
        updated_at = now()
    where user_id = p_staff_user_id
      and provider = 'email';
  end if;

  update public.user_profiles
  set full_name = v_clean_name,
      role = v_clean_role,
      email = v_clean_email
  where auth_user_id = p_staff_user_id
    and gym_id = v_gym_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.update_staff_profile(uuid, text, text, text) from public, anon;
grant execute on function public.update_staff_profile(uuid, text, text, text) to authenticated;
