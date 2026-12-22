-- 032_retest_security_fixes.sql
-- Remediates non-Razorpay findings from the 22 Dec 2026 Production Retest Report:
--   Finding #2 (latent): Per-(email+IP) + per-IP rate limiting and row cleanup on
--                        resolve_staff_auth_email_rate_limited.
--   Finding #3:          Validate gym UUID BEFORE creating rate-limit rows (prevents
--                        unbounded DB growth from random UUIDs), auto-prune expired
--                        rate-limit buckets, scope check-in limit per (gym+member_code)
--                        with higher gym ceiling, and mask full member name in public
--                        QR response to prevent sequential full-name harvesting.
--   Finding #5:          Force priority='medium' for anonymous contact inquiries and
--                        add server-side rate limiting on submit_contact_inquiry.

create schema if not exists private;

-- =============================================================================
-- Shared rate-limiter helper with automatic expiry cleanup
-- =============================================================================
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
  -- Periodically prune stale buckets so random keys cannot grow the table indefinitely.
  delete from private.qr_rate_limits
  where window_started_at < v_now - interval '2 hours';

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

-- Helper: mask a member name for public unauthenticated QR confirmation
-- e.g. "Rahul Patel" -> "R*** P." so sequential probing cannot harvest full names.
create or replace function private.mask_public_name(p_full_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_trimmed text := trim(coalesce(p_full_name, ''));
  v_parts text[];
  v_first text;
  v_last text;
begin
  if v_trimmed = '' then
    return 'Member';
  end if;
  v_parts := regexp_split_to_array(v_trimmed, '\s+');
  v_first := v_parts[1];
  if array_length(v_parts, 1) >= 2 then
    v_last := v_parts[array_length(v_parts, 1)];
    return left(v_first, 1) || '*** ' || left(v_last, 1) || '.';
  end if;
  return left(v_first, 1) || '***';
end;
$$;

-- =============================================================================
-- FINDING #2 (latent): Per-(email+IP) + per-IP throttling & cleanup
-- =============================================================================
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
  v_clean_ip text := coalesce(left(trim(coalesce(p_ip, '')), 64), '');
  v_pair_fails integer := 0;
  v_ip_fails integer := 0;
  v_email_fails integer := 0;
  v_resolved text := null;
begin
  if v_clean_email = '' or p_password is null or char_length(p_password) = 0 then
    return null;
  end if;

  -- Prune stale audit/attempt rows older than 24 hours.
  delete from private.staff_resolve_attempts
  where attempted_at < now() - interval '24 hours';

  if v_clean_ip <> '' then
    select count(*)::int into v_pair_fails
    from private.staff_resolve_attempts a
    where a.email_norm = v_clean_email
      and a.ip_address = v_clean_ip
      and a.matched = false
      and a.attempted_at >= now() - interval '15 minutes';

    if v_pair_fails >= 5 then
      raise exception 'Too many failed login attempts. Please wait 15 minutes and try again.';
    end if;

    select count(*)::int into v_ip_fails
    from private.staff_resolve_attempts a
    where a.ip_address = v_clean_ip
      and a.matched = false
      and a.attempted_at >= now() - interval '15 minutes';

    if v_ip_fails >= 20 then
      raise exception 'Too many failed login attempts from this network. Please wait 15 minutes and try again.';
    end if;
  end if;

  -- Global burst guard per email (high enough to avoid easy targeted lockout of a valid user).
  select count(*)::int into v_email_fails
  from private.staff_resolve_attempts a
  where a.email_norm = v_clean_email
    and a.matched = false
    and a.attempted_at >= now() - interval '15 minutes';

  if v_email_fails >= 30 then
    raise exception 'Too many failed login attempts. Please wait 15 minutes and try again.';
  end if;

  v_resolved := public.resolve_staff_auth_email(v_clean_email, p_password);

  insert into private.staff_resolve_attempts (email_norm, ip_address, matched)
  values (v_clean_email, v_clean_ip, v_resolved is not null);

  return v_resolved;
end;
$$;

revoke all on function public.resolve_staff_auth_email_rate_limited(text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_staff_auth_email_rate_limited(text, text, text) to service_role;

-- =============================================================================
-- FINDING #3: Validate gym BEFORE rate-limit writes + mask member names
-- =============================================================================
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
  -- Validate gym existence FIRST so random UUID probes never insert rate-limit rows.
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

  -- Per-member attempt cap (prevents bogus probes from blocking other real members)
  if not private.check_qr_rate_limit('qr_chk_code:' || p_gym_id::text || ':' || left(v_clean, 24), 10, 60) then
    raise exception 'Too many attempts for this Member ID. Please wait a minute and try again.';
  end if;

  -- Generous per-gym safety ceiling (300/min allows busy peaks without enabling floods)
  if not private.check_qr_rate_limit('qr_chk_gym:' || p_gym_id::text, 300, 60) then
    raise exception 'Check-in desk is busy right now. Please wait a moment and try again.';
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
      private.mask_public_name(v_member.full_name),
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
    private.mask_public_name(v_member.full_name),
    v_member.member_code,
    v_inserted.checked_in_at,
    v_inserted.checkin_date_ist,
    false;
end;
$$;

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
  -- Validate gym existence FIRST so random UUIDs cannot insert rate-limit rows.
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

  if not private.check_qr_rate_limit('qr_trial_gym:' || p_gym_id::text, 120, 3600) then
    raise exception 'Too many trial submissions right now. Please register at reception.';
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
-- FINDING #5: Lock contact inquiry priority & add rate limiting
-- =============================================================================
create or replace function public.submit_contact_inquiry(
  p_name text,
  p_email text,
  p_subject text,
  p_message text,
  p_priority text default 'medium'
)
returns public.support_tickets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_subject text := trim(coalesce(p_subject, ''));
  v_message text := trim(coalesce(p_message, ''));
  v_gym_id uuid := (select public.current_gym_id());
  v_priority text := 'medium';
  v_ticket_num text;
  v_created public.support_tickets%rowtype;
begin
  if char_length(v_name) < 2 then
    raise exception 'Enter your name (minimum 2 characters)';
  end if;
  if v_email = '' or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid email address';
  end if;
  if char_length(v_subject) < 3 then
    raise exception 'Enter a brief subject';
  end if;
  if char_length(v_message) < 5 then
    raise exception 'Please describe how we can help';
  end if;

  -- Rate-limit public contact inquiries per email (3/hr) and globally (60/hr).
  if not private.check_qr_rate_limit('contact_email:' || left(v_email, 120), 3, 3600) then
    raise exception 'You have already sent several inquiries recently. Please wait an hour and try again.';
  end if;
  if not private.check_qr_rate_limit('contact_global', 60, 3600) then
    raise exception 'Inquiry inbox is busy right now. Please try again shortly.';
  end if;

  -- Never allow anonymous callers to escalate ticket priority.
  if auth.uid() is not null and lower(trim(coalesce(p_priority, 'medium'))) in ('low', 'medium', 'high', 'urgent') then
    v_priority := lower(trim(coalesce(p_priority, 'medium')));
  else
    v_priority := 'medium';
  end if;

  v_ticket_num := 'TKT-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.support_tickets (
    ticket_number, gym_id, requester_name, requester_email, subject, message, priority, status
  )
  values (
    v_ticket_num, v_gym_id, v_name, v_email, v_subject, v_message, v_priority, 'open'
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.submit_contact_inquiry(text, text, text, text, text) from public;
grant execute on function public.submit_contact_inquiry(text, text, text, text, text) to anon, authenticated;
