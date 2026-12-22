-- 031_security_audit_hardening.sql
-- Remediates non-Razorpay security findings from the 22 Dec 2026 production test report:
--   Finding #2: Lock down direct REST UPDATE of billing/status columns on public.gyms.
--   Finding #3: Harden public QR check-in (no member PII in errors) + server-side rate limiting.
--   Finding #5: Revoke anon/authenticated EXECUTE on resolve_staff_auth_email oracle;
--               restrict to service_role (called only via rate-limited Edge Function).
--   Bonus:      Revoke anon EXECUTE on gym_plan_slug(uuid).

create schema if not exists private;

-- =============================================================================
-- FINDING #2: Lock down public.gyms billing/status columns
-- =============================================================================
revoke update on public.gyms from authenticated;
grant update (
  name,
  city,
  phone,
  phone_country_code,
  duplicate_checkin_rule,
  logo_url
) on public.gyms to authenticated;

create or replace function private.guard_gyms_billing_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Allow trusted server-side contexts (SECURITY DEFINER RPCs, postgres, supabase_admin, service_role)
  -- and verified Super Admins; block direct client REST writes to billing/status columns.
  if current_user = 'authenticated' and not coalesce((select private.is_super_admin()), false) then
    if new.subscription_plan_id is distinct from old.subscription_plan_id
       or new.subscription_status is distinct from old.subscription_status
       or new.billing_cycle is distinct from old.billing_cycle
       or new.account_status is distinct from old.account_status
       or new.trial_ends_at is distinct from old.trial_ends_at
       or new.subscription_renews_at is distinct from old.subscription_renews_at
       or new.archived_at is distinct from old.archived_at
       or new.parent_gym_id is distinct from old.parent_gym_id
    then
      raise exception 'Forbidden: billing, plan, and account status columns cannot be modified directly.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_gyms_billing_columns on public.gyms;
create trigger trg_guard_gyms_billing_columns
  before update on public.gyms
  for each row
  execute function private.guard_gyms_billing_columns();

-- =============================================================================
-- FINDING #3: Harden public QR check-in & add server-side rate limiting
-- =============================================================================
create table if not exists private.qr_rate_limits (
  bucket_key text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now()
);

create or replace function private.check_qr_rate_limit(
  p_bucket text,
  p_max_attempts integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_row private.qr_rate_limits%rowtype;
begin
  insert into private.qr_rate_limits (bucket_key, attempts, window_started_at)
  values (p_bucket, 1, v_now)
  on conflict (bucket_key) do update
  set attempts = case
        when private.qr_rate_limits.window_started_at + make_interval(secs => p_window_seconds) < v_now
          then 1
        else private.qr_rate_limits.attempts + 1
      end,
      window_started_at = case
        when private.qr_rate_limits.window_started_at + make_interval(secs => p_window_seconds) < v_now
          then v_now
        else private.qr_rate_limits.window_started_at
      end
  returning * into v_row;

  return v_row.attempts <= p_max_attempts;
end;
$$;

-- Hardened QR check-in: strips member full names/codes from all public errors
-- and applies per-gym rate limiting against scripted enumeration.
create or replace function public.qr_check_in_by_member_code(p_gym_id uuid, p_member_code text)
returns table(
  attendance_id uuid,
  gym_name text,
  member_id uuid,
  member_name text,
  member_code text,
  checked_in_at timestamp with time zone,
  checkin_date_ist date,
  already_checked_in boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym public.gyms%rowtype;
  v_clean text;
  v_numeric text;
  v_member public.members%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_has_plans boolean;
  v_has_valid_plan boolean;
  v_existing public.attendance%rowtype;
  v_inserted public.attendance%rowtype;
begin
  if not private.check_qr_rate_limit('qr_checkin:' || coalesce(p_gym_id::text, 'none'), 60, 60) then
    raise exception 'Too many check-in attempts. Please wait a moment and try again.';
  end if;

  select * into v_gym from public.gyms where id = p_gym_id;
  if not found or v_gym.account_status <> 'active' then
    raise exception 'Invalid gym reception QR code.';
  end if;

  if not public.gym_has_qr_attendance(p_gym_id) then
    raise exception 'QR attendance is available on Pro and Enterprise plans only. Please mark attendance at reception.';
  end if;

  v_clean := upper(regexp_replace(trim(coalesce(p_member_code, '')), '\s+', '', 'g'));
  if v_clean = '' then
    raise exception 'Enter your Member ID.';
  end if;

  v_numeric := regexp_replace(v_clean, '^#', '');

  select * into v_member
  from public.members m
  where m.gym_id = p_gym_id
    and (
      upper(m.member_code) = v_clean
      or (v_numeric ~ '^[0-9]+$' and (upper(m.member_code) = v_numeric or upper(m.member_code) = ('IV-' || v_numeric)))
      or (v_clean ~ '^IV-[0-9]+$' and upper(m.member_code) = substring(v_clean from 4))
    )
  limit 1;

  -- Generic error without echoing member name, code, or gym name to prevent enumeration.
  if not found then
    raise exception 'Unable to verify Member ID. Please check your ID or ask reception.';
  end if;

  select exists(
    select 1 from public.member_memberships ms
    where ms.member_id = v_member.id
      and ms.gym_id = p_gym_id
      and ms.status <> 'cancelled'
  ) into v_has_plans;

  if v_has_plans then
    select exists(
      select 1 from public.member_memberships ms
      where ms.member_id = v_member.id
        and ms.gym_id = p_gym_id
        and ms.status <> 'cancelled'
        and ms.end_date >= v_today
    ) into v_has_valid_plan;

    if not v_has_valid_plan then
      if v_member.status = 'active' then
        update public.members
        set status = 'inactive', updated_at = now()
        where id = v_member.id and gym_id = p_gym_id;
      end if;
      raise exception 'Unable to check in. Your membership may be inactive or expired — please contact reception.';
    end if;
  end if;

  if v_member.status <> 'active' then
    raise exception 'Unable to check in. Your membership may be inactive or expired — please contact reception.';
  end if;

  select * into v_existing
  from public.attendance a
  where a.gym_id = p_gym_id
    and a.member_id = v_member.id
    and a.checkin_date_ist = v_today
  limit 1;

  if found then
    return query select
      v_existing.id,
      v_gym.name,
      v_member.id,
      v_member.full_name,
      v_member.member_code,
      v_existing.checked_in_at,
      v_existing.checkin_date_ist,
      true;
    return;
  end if;

  perform set_config('gym_os.qr_checkin', '1', true);

  insert into public.attendance (gym_id, member_id, checked_in_at, checkin_date_ist, recorded_by, note)
  values (p_gym_id, v_member.id, now(), v_today, null, 'Self check-in via Reception QR')
  returning * into v_inserted;

  perform set_config('gym_os.qr_checkin', '', true);

  return query select
    v_inserted.id,
    v_gym.name,
    v_member.id,
    v_member.full_name,
    v_member.member_code,
    v_inserted.checked_in_at,
    v_inserted.checkin_date_ist,
    false;
end;
$$;

-- Rate-limited trial visitor registration (prevents bot spam)
create or replace function public.qr_register_trial_visitor(
  p_gym_id uuid,
  p_full_name text,
  p_phone text,
  p_address text,
  p_notes text default ''::text
)
returns table(
  visitor_id uuid,
  gym_name text,
  visitor_name text,
  visitor_phone text,
  visitor_address text,
  visitor_notes text,
  visit_date_ist date,
  visited_at timestamp with time zone
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_gym public.gyms%rowtype;
  v_name text;
  v_phone text;
  v_address text;
  v_notes text;
  v_inserted public.trial_visitors%rowtype;
begin
  if not private.check_qr_rate_limit('qr_trial_gym:' || coalesce(p_gym_id::text, 'none'), 30, 3600) then
    raise exception 'Too many trial submissions right now. Please register at reception.';
  end if;

  select g.* into v_gym from public.gyms g where g.id = p_gym_id;
  if not found or v_gym.account_status <> 'active' then
    raise exception 'Invalid gym reception QR code.';
  end if;

  if not public.gym_has_qr_attendance(p_gym_id) then
    raise exception 'QR check-in is available on Pro and Enterprise plans only. Please register at reception.';
  end if;

  v_name := trim(coalesce(p_full_name, ''));
  if char_length(v_name) < 2 then
    raise exception 'Enter your full name (minimum 2 characters).';
  end if;

  v_phone := regexp_replace(trim(coalesce(p_phone, '')), '\D', '', 'g');
  if char_length(v_phone) < 10 then
    raise exception 'Enter a valid 10-digit phone number.';
  end if;

  if not private.check_qr_rate_limit('qr_trial_phone:' || p_gym_id::text || ':' || v_phone, 3, 3600) then
    raise exception 'A trial visit with this number was already submitted recently. Please ask reception.';
  end if;

  v_address := trim(coalesce(p_address, ''));
  if char_length(v_address) < 2 then
    raise exception 'Enter your address or locality.';
  end if;

  v_notes := trim(coalesce(p_notes, ''));

  insert into public.trial_visitors (
    gym_id,
    full_name,
    phone,
    address,
    notes,
    visit_date_ist,
    visited_at
  )
  values (
    v_gym.id,
    v_name,
    v_phone,
    v_address,
    v_notes,
    (now() at time zone 'Asia/Kolkata')::date,
    now()
  )
  returning * into v_inserted;

  return query
  select
    v_inserted.id,
    v_gym.name,
    v_inserted.full_name,
    v_inserted.phone,
    v_inserted.address,
    v_inserted.notes,
    v_inserted.visit_date_ist,
    v_inserted.visited_at;
end;
$$;

-- =============================================================================
-- FINDING #5: Lock down resolve_staff_auth_email oracle
-- =============================================================================
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'resolve_staff_auth_email'
  ) then
    execute 'revoke all on function public.resolve_staff_auth_email(text, text) from public, anon, authenticated';
    execute 'grant execute on function public.resolve_staff_auth_email(text, text) to service_role';
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'gym_plan_slug'
  ) then
    execute 'revoke all on function public.gym_plan_slug(uuid) from public, anon';
    execute 'grant execute on function public.gym_plan_slug(uuid) to authenticated';
  end if;
end;
$$;

-- Rate-limit & audit log table for the server-side resolve-staff-login Edge Function
create table if not exists private.staff_resolve_attempts (
  id uuid primary key default gen_random_uuid(),
  email_norm text not null,
  ip_address text not null default '',
  matched boolean not null default false,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_staff_resolve_attempts_lookup
  on private.staff_resolve_attempts(email_norm, attempted_at desc);

create or replace function public.resolve_staff_auth_email_rate_limited(
  p_email text,
  p_password text,
  p_ip text default ''
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_recent_fails integer := 0;
  v_resolved text := null;
begin
  if v_clean_email = '' or p_password is null or char_length(p_password) = 0 then
    return null;
  end if;

  select count(*)::int into v_recent_fails
  from private.staff_resolve_attempts a
  where a.email_norm = v_clean_email
    and a.matched = false
    and a.attempted_at >= now() - interval '15 minutes';

  if v_recent_fails >= 5 then
    raise exception 'Too many failed login attempts. Please wait 15 minutes and try again.';
  end if;

  v_resolved := public.resolve_staff_auth_email(v_clean_email, p_password);

  insert into private.staff_resolve_attempts (email_norm, ip_address, matched)
  values (v_clean_email, coalesce(left(p_ip, 64), ''), v_resolved is not null);

  return v_resolved;
end;
$$;

revoke all on function public.resolve_staff_auth_email_rate_limited(text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_staff_auth_email_rate_limited(text, text, text) to service_role;
