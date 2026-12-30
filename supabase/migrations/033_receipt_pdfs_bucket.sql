-- 033_receipt_pdfs_bucket.sql
-- Private Supabase Storage bucket (`receipt-pdfs`) for shareable signed PDF receipt links
-- attached inside Gmail drafts so staff never need to download the PDF first.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipt-pdfs',
  'receipt-pdfs',
  false,
  5242880,
  array['application/pdf']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- No public/anon read policy: members access receipts strictly via unguessable signed URLs.
-- Staff (`owner` / `manager`) get SELECT + INSERT + UPDATE + DELETE scoped to `<gym_id>/...`
-- (SELECT + INSERT + UPDATE are all required for Storage upsert and createSignedUrl).

drop policy if exists "receipt_pdfs_staff_select" on storage.objects;
create policy "receipt_pdfs_staff_select"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'receipt-pdfs'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "receipt_pdfs_staff_insert" on storage.objects;
create policy "receipt_pdfs_staff_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'receipt-pdfs'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "receipt_pdfs_staff_update" on storage.objects;
create policy "receipt_pdfs_staff_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'receipt-pdfs'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  )
  with check (
    bucket_id = 'receipt-pdfs'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "receipt_pdfs_staff_delete" on storage.objects;
create policy "receipt_pdfs_staff_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'receipt-pdfs'
    and exists (
      select 1
      from public.user_profiles up
      where up.auth_user_id = (select auth.uid())
        and up.role in ('owner', 'manager')
        and up.active = true
        and up.gym_id::text = (storage.foldername(name))[1]
    )
  );
