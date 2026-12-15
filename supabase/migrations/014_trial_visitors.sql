create table if not exists public.trial_visitors (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  full_name text not null,
  phone text not null,
  address text not null default '',
  notes text not null default '',
  visit_date_ist date not null default ((now() at time zone 'Asia/Kolkata')::date),
  visited_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_trial_visitors_gym_date
  on public.trial_visitors (gym_id, visit_date_ist desc, visited_at desc);

alter table public.trial_visitors enable row level security;

drop policy if exists trial_visitors_staff_select on public.trial_visitors;
create policy trial_visitors_staff_select on public.trial_visitors
  for select
  to authenticated
  using (gym_id = public.current_gym_id());

grant select on public.trial_visitors to authenticated;

drop function if exists public.qr_register_trial_visitor(uuid, text, text, text, text);
create or replace function public.qr_register_trial_visitor(
  p_gym_id uuid,
  p_full_name text,
  p_phone text,
  p_address text,
  p_notes text default ''
)
returns table (
  visitor_id uuid,
  gym_name text,
  visitor_name text,
  visitor_phone text,
  visitor_address text,
  visitor_notes text,
  visit_date_ist date,
  visited_at timestamptz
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
  select g.* into v_gym from public.gyms g where g.id = p_gym_id;
  if not found then
    raise exception 'Invalid gym reception QR code.';
  end if;

  if v_gym.account_status <> 'active' then
    raise exception 'This gym workspace is currently unavailable.';
  end if;

  v_name := trim(coalesce(p_full_name, ''));
  if char_length(v_name) < 2 then
    raise exception 'Enter your full name (minimum 2 characters).';
  end if;

  v_phone := regexp_replace(trim(coalesce(p_phone, '')), '\D', '', 'g');
  if char_length(v_phone) < 10 then
    raise exception 'Enter a valid 10-digit phone number.';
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

revoke all on function public.qr_register_trial_visitor(uuid, text, text, text, text) from public;
grant execute on function public.qr_register_trial_visitor(uuid, text, text, text, text) to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.trial_visitors;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
