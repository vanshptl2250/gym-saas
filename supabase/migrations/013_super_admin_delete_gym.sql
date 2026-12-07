create or replace function public.super_admin_delete_gym(
  p_gym_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym public.gyms%rowtype;
begin
  if not (select private.is_super_admin()) then
    raise exception 'Super Admin privileges required';
  end if;

  select * into v_gym from public.gyms where id = p_gym_id;
  if not found then
    raise exception 'Gym workspace not found';
  end if;

  perform private.log_platform_audit(
    'gym.deleted',
    'gym',
    v_gym.id::text,
    v_gym.name,
    jsonb_build_object(
      'city', v_gym.city,
      'account_status', v_gym.account_status
    )
  );

  delete from public.gyms where id = p_gym_id;
end;
$$;

revoke all on function public.super_admin_delete_gym(uuid) from public, anon;
grant execute on function public.super_admin_delete_gym(uuid) to authenticated;
