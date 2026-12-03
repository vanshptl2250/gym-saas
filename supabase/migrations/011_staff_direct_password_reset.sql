-- Gym OS — Direct Owner Staff Password Reset (No Email Required)
-- Run this migration once in your Supabase SQL Editor.
-- Allows a Gym Owner to directly set a new login password for any non-owner staff account.

create extension if not exists pgcrypto;

create or replace function public.reset_staff_password(
  p_staff_user_id uuid,
  p_new_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_uid uuid := auth.uid();
  v_gym_id uuid := (select public.current_gym_id());
  v_target public.user_profiles%rowtype;
  v_ext_schema text;
  v_hash text;
begin
  if v_owner_uid is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) <> 'owner' or v_gym_id is null then
    raise exception 'Only an active gym owner can reset staff passwords';
  end if;

  if p_staff_user_id is null or p_staff_user_id = v_owner_uid then
    raise exception 'Use your account settings to change your own owner password';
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
    raise exception 'Gym owner passwords cannot be reset from staff management';
  end if;

  if p_new_password is null or char_length(trim(p_new_password)) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto'
  limit 1;

  if v_ext_schema is null then
    raise exception 'pgcrypto extension is required to hash staff passwords';
  end if;

  execute format(
    'select %I.crypt($1, %I.gen_salt($2))',
    v_ext_schema,
    v_ext_schema
  )
  using p_new_password, 'bf'
  into v_hash;

  update auth.users
  set encrypted_password = v_hash,
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      updated_at = now()
  where id = p_staff_user_id;

  if not found then
    raise exception 'Authentication account was not found for this staff user';
  end if;
end;
$$;

revoke all on function public.reset_staff_password(uuid, text) from public, anon;
grant execute on function public.reset_staff_password(uuid, text) to authenticated;
