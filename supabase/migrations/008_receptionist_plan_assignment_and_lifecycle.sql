-- Gym OS — Receptionist Plan Assignment & Automatic Inactive Member Lifecycle
-- Run this migration once in your Supabase SQL Editor.

-- ============================================================================
-- 1. Enforce New Members Always Start Inactive & Ended Plans Become Inactive
-- ============================================================================

alter table public.members
  alter column status set default 'inactive';

create or replace function public.before_member_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  seq_num integer;
begin
  if tg_op = 'INSERT' then
    if new.member_code is null or trim(new.member_code) = '' or new.member_code = 'AUTO' then
      loop
        update public.gyms
        set next_member_seq = next_member_seq + 1
        where id = new.gym_id
        returning next_member_seq - 1 into seq_num;

        exit when not exists (
          select 1
          from public.members m
          where m.gym_id = new.gym_id
            and m.member_code = seq_num::text
        );
      end loop;

      new.member_code := seq_num::text;
    end if;

    -- Newly registered members always start inactive until an active/upcoming plan is assigned
    new.status := 'inactive';
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.before_member_write() from public, anon, authenticated;

-- Sync existing members whose plan has ended or who have no active/upcoming plan to inactive
update public.members m
set status = 'inactive',
    updated_at = now()
where m.status = 'active'
  and not exists (
    select 1
    from public.member_memberships ms
    where ms.member_id = m.id
      and ms.gym_id = m.gym_id
      and ms.status <> 'cancelled'
      and ms.end_date >= (now() at time zone 'Asia/Kolkata')::date
  );

-- ============================================================================
-- 2. Allow Receptionist to Assign Existing Plans (Without Plan Creation Access)
--    - membership_plans insert/update stays strictly Owner & Manager only.
--    - payments select/insert stays strictly Owner & Manager only.
-- ============================================================================

drop policy if exists memberships_insert_gym on public.member_memberships;
create policy memberships_insert_gym on public.member_memberships
  for insert to authenticated
  with check (
    gym_id = public.current_gym_id()
    and public.current_user_role() in ('owner', 'manager', 'receptionist')
  );
