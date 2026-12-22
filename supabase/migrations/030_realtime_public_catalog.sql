-- 030_realtime_public_catalog.sql
-- Enables Supabase Realtime broadcasts for public.saas_plans and
-- public.platform_settings so plan price/discount/detail edits in Platform Admin
-- update open Landing Pages and My Plan screens instantly across devices.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'saas_plans'
    ) then
      execute 'alter publication supabase_realtime add table public.saas_plans';
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'platform_settings'
    ) then
      execute 'alter publication supabase_realtime add table public.platform_settings';
    end if;
  end if;
end;
$$;
