-- Enable Supabase Realtime replication for non-payment operational tables
-- matching frontend subscriptions in supabaseService.ts and superAdminService.ts.
do $$
declare
  v_table text;
  v_tables text[] := array[
    'attendance',
    'members',
    'membership_plans',
    'member_memberships',
    'user_profiles',
    'gyms',
    'saas_plans',
    'support_tickets',
    'platform_notifications'
  ];
begin
  foreach v_table in array v_tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
