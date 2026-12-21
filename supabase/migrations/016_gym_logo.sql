-- 016_gym_logo.sql
-- Per-gym customizable logo URL, public Supabase Storage bucket (`gym-logos`),
-- owner-only tenant-isolated storage RLS policies, and updated QR check-in RPC.

alter table public.gyms
  add column if not exists logo_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'gyms_logo_url_http_check'
      and conrelid = 'public.gyms'::regclass
  ) then
    alter table public.gyms
      add constraint gyms_logo_url_http_check
      check (logo_url is null or (char_length(logo_url) <= 2048 and logo_url ~* '^https?://'));
  end if;
end $$;

-- Recreate get_qr_gym_info so doorway QR check-in pages display each gym's own logo.
drop function if exists public.get_qr_gym_info(uuid);

create or replace function public.get_qr_gym_info(p_gym_id uuid)
returns table(gym_id uuid, gym_name text, city text, logo_url text)
language sql
stable
security definer
set search_path to ''
as $$
  select g.id as gym_id, g.name as gym_name, g.city, g.logo_url
  from public.gyms g
  where g.id = p_gym_id
  limit 1;
$$;

grant execute on function public.get_qr_gym_info(uuid) to anon, authenticated;

-- Create dedicated public bucket for gym logos (2 MB max, raster images only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gym-logos',
  'gym-logos',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read so doorway QR check-in pages, receipts, and posters load logos cleanly.
drop policy if exists "gym_logos_public_read" on storage.objects;
create policy "gym_logos_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'gym-logos');

-- Owner-only tenant-isolated writes scoped to `<gym_id>/...`.
drop policy if exists "gym_logos_owner_insert" on storage.objects;
create policy "gym_logos_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'gym-logos'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "gym_logos_owner_update" on storage.objects;
create policy "gym_logos_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'gym-logos'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'gym-logos'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "gym_logos_owner_delete" on storage.objects;
create policy "gym_logos_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'gym-logos'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role = 'owner'
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );
