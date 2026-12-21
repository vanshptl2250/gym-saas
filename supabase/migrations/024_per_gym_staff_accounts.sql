-- 024_per_gym_staff_accounts.sql
-- Allows every gym profile to add and manage its own independent staff accounts
-- even when the same email address is already registered in another gym profile.
-- Each gym's staff account gets its own isolated auth.users row, role, password,
-- and lifecycle; deleting or editing staff in one gym never affects another gym.

create extension if not exists pgcrypto;

-- 1. Atomic per-gym staff account creator (bypasses global auth.users email lock
--    safely by using an internal unique auth email when the real email already
--    exists elsewhere in auth.users, while storing the real email in user_profiles).
create or replace function public.create_staff_account(
  p_full_name text,
  p_email text,
  p_password text,
  p_role text default 'receptionist'::text
)
returns public.user_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_uid uuid := auth.uid();
  v_gym_id uuid := (select public.current_gym_id());
  v_clean_name text := trim(coalesce(p_full_name, ''));
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_clean_role text := lower(trim(coalesce(p_role, 'receptionist')));
  v_instance_id uuid;
  v_user_id uuid := gen_random_uuid();
  v_auth_email text;
  v_ext_schema text;
  v_hash text;
  v_created public.user_profiles%rowtype;
begin
  if v_owner_uid is null then
    raise exception 'Authentication required';
  end if;

  if (select public.current_user_role()) <> 'owner' or v_gym_id is null then
    raise exception 'Only an active gym owner can provision staff accounts';
  end if;

  if v_clean_role not in ('manager', 'receptionist', 'trainer') then
    raise exception 'Invalid staff role: %', p_role;
  end if;

  if char_length(v_clean_name) < 2 then
    raise exception 'Enter staff full name (at least 2 characters)';
  end if;

  if v_clean_email = '' or v_clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address for the staff login';
  end if;

  if p_password is null or char_length(trim(p_password)) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  -- Enforce duplicate check strictly within THIS gym profile only.
  if exists (
    select 1
    from public.user_profiles up
    where up.gym_id = v_gym_id
      and lower(trim(coalesce(up.email, ''))) = v_clean_email
  ) then
    raise exception 'This email is already registered as a staff member in your gym.';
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
  using p_password, 'bf'
  into v_hash;

  -- Reuse real email if unused globally (enables email reset directly);
  -- otherwise allocate a unique per-gym internal login email.
  if exists (
    select 1
    from auth.users u
    where lower(trim(coalesce(u.email, ''))) = v_clean_email
  ) then
    v_auth_email := 'staff-' || replace(v_user_id::text, '-', '') || '@staff.gymos.local';
  else
    v_auth_email := v_clean_email;
  end if;

  select id into v_instance_id from auth.instances limit 1;
  if v_instance_id is null then
    v_instance_id := '00000000-0000-0000-0000-000000000000'::uuid;
  end if;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    email_change_token_current,
    reauthentication_token,
    phone_change,
    phone_change_token,
    is_super_admin,
    is_sso_user,
    is_anonymous
  ) values (
    v_instance_id,
    v_user_id,
    'authenticated',
    'authenticated',
    v_auth_email,
    v_hash,
    now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object(
      'full_name', v_clean_name,
      'email', v_auth_email,
      'display_email', v_clean_email,
      'gym_id', v_gym_id::text,
      'email_verified', true,
      'phone_verified', false
    ),
    now(),
    now(),
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    false,
    false,
    false
  );

  insert into auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    v_user_id,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_auth_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    v_user_id::text,
    now(),
    now(),
    now()
  );

  -- Insert profile in the same transaction so plan-limit triggers roll back
  -- auth.users cleanly if the gym is already at its staff limit.
  insert into public.user_profiles (auth_user_id, gym_id, full_name, email, role, active)
  values (v_user_id, v_gym_id, v_clean_name, v_clean_email, v_clean_role, true)
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.create_staff_account(text, text, text, text) from public, anon;
grant execute on function public.create_staff_account(text, text, text, text) to authenticated;

-- 2. Password-verified auth email resolver for multi-gym staff sign-in.
--    Returns a scoped internal auth email ONLY when the password matches exactly,
--    preventing email or gym enumeration.
create or replace function public.resolve_staff_auth_email(
  p_email text,
  p_password text
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_ext_schema text;
  v_rec record;
  v_match boolean;
begin
  if v_clean_email = '' or p_password is null or p_password = '' then
    return null;
  end if;

  select n.nspname into v_ext_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto'
  limit 1;

  if v_ext_schema is null then
    return null;
  end if;

  for v_rec in
    select u.email as auth_email, u.encrypted_password
    from public.user_profiles up
    join auth.users u on u.id = up.auth_user_id
    where up.role <> 'owner'
      and lower(trim(coalesce(up.email, ''))) = v_clean_email
      and lower(trim(coalesce(u.email, ''))) <> v_clean_email
      and u.encrypted_password is not null
    order by up.active desc, up.created_at desc
  loop
    execute format(
      'select (%I.crypt($1, $2) = $2)',
      v_ext_schema
    )
    using p_password, v_rec.encrypted_password
    into v_match;

    if coalesce(v_match, false) then
      return v_rec.auth_email;
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.resolve_staff_auth_email(text, text) from public;
grant execute on function public.resolve_staff_auth_email(text, text) to anon, authenticated;

-- 3. Update staff profile editing so duplicate email checks stay scoped to THIS gym.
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
  v_current_auth_email text;
  v_next_auth_email text;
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
    -- Check duplicate strictly within this gym profile only.
    if exists (
      select 1
      from public.user_profiles up
      where up.gym_id = v_gym_id
        and lower(trim(coalesce(up.email, ''))) = v_clean_email
        and up.auth_user_id <> p_staff_user_id
    ) then
      raise exception 'This email is already registered as a staff member in your gym.';
    end if;

    select lower(trim(coalesce(u.email, ''))) into v_current_auth_email
    from auth.users u
    where u.id = p_staff_user_id;

    if not found then
      raise exception 'Authentication account was not found for this staff user';
    end if;

    if v_current_auth_email like '%@staff.gymos.local' then
      -- Already isolated: keep unique internal login email; display email updates below.
      v_next_auth_email := v_current_auth_email;
    elsif exists (
      select 1
      from auth.users u
      where lower(trim(coalesce(u.email, ''))) = v_clean_email
        and u.id <> p_staff_user_id
    ) then
      -- Desired email is used by another gym/account: isolate this staff auth record cleanly.
      v_next_auth_email := 'staff-' || replace(p_staff_user_id::text, '-', '') || '@staff.gymos.local';
    else
      v_next_auth_email := v_clean_email;
    end if;

    if v_next_auth_email <> v_current_auth_email then
      update auth.users
      set email = v_next_auth_email,
          email_confirmed_at = coalesce(email_confirmed_at, now()),
          raw_user_meta_data = jsonb_set(
            jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{email}', to_jsonb(v_next_auth_email), true),
            '{display_email}',
            to_jsonb(v_clean_email),
            true
          ),
          updated_at = now()
      where id = p_staff_user_id;

      update auth.identities
      set identity_data = jsonb_set(
            coalesce(identity_data, '{}'::jsonb),
            '{email}',
            to_jsonb(v_next_auth_email),
            true
          ),
          provider_id = case
            when lower(coalesce(provider_id, '')) = v_old_email then v_next_auth_email
            else provider_id
          end,
          updated_at = now()
      where user_id = p_staff_user_id
        and provider = 'email';
    else
      update auth.users
      set raw_user_meta_data = jsonb_set(
            coalesce(raw_user_meta_data, '{}'::jsonb),
            '{display_email}',
            to_jsonb(v_clean_email),
            true
          ),
          updated_at = now()
      where id = p_staff_user_id;
    end if;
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
