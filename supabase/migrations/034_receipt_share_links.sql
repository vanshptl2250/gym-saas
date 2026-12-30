-- 034_receipt_share_links.sql
-- Maps short branded receipt URLs (/receipt/<gym-slug>/<member-code>/<receipt-number>)
-- to private PDF objects stored in the `receipt-pdfs` Storage bucket.

create table if not exists public.receipt_share_links (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  gym_slug text not null check (char_length(gym_slug) between 1 and 80),
  member_code text not null check (char_length(member_code) between 1 and 40),
  receipt_number text not null check (char_length(receipt_number) between 1 and 60),
  storage_path text not null,
  created_at timestamptz not null default now(),
  constraint receipt_share_links_payment_unique unique (payment_id),
  constraint receipt_share_links_slug_unique unique (gym_slug, member_code, receipt_number)
);

alter table public.receipt_share_links enable row level security;

revoke all on table public.receipt_share_links from anon;
grant select, insert, update, delete on table public.receipt_share_links to authenticated, service_role;

drop policy if exists "receipt_share_links_staff_select" on public.receipt_share_links;
create policy "receipt_share_links_staff_select"
  on public.receipt_share_links
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id = receipt_share_links.gym_id
    )
  );

drop policy if exists "receipt_share_links_staff_insert" on public.receipt_share_links;
create policy "receipt_share_links_staff_insert"
  on public.receipt_share_links
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id = receipt_share_links.gym_id
    )
  );

drop policy if exists "receipt_share_links_staff_update" on public.receipt_share_links;
create policy "receipt_share_links_staff_update"
  on public.receipt_share_links
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id = receipt_share_links.gym_id
    )
  )
  with check (
    exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id = receipt_share_links.gym_id
    )
  );

drop policy if exists "receipt_share_links_staff_delete" on public.receipt_share_links;
create policy "receipt_share_links_staff_delete"
  on public.receipt_share_links
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id = receipt_share_links.gym_id
    )
  );
