create schema atithi_private;
revoke all on schema atithi_private from public, anon, authenticated, service_role;

create table atithi_private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table atithi_private.role_allowlist (
  email text primary key check (email = lower(trim(email)) and email <> ''),
  role text not null check (role in ('owner', 'staff'))
);

create function atithi_private.provision_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into atithi_private.profiles (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function atithi_private.provision_profile() from public, anon, authenticated, service_role;

create trigger atithi_provision_profile after insert on auth.users
for each row execute function atithi_private.provision_profile();

insert into atithi_private.profiles (user_id)
select id from auth.users on conflict (user_id) do nothing;

-- The Edge Function supplies the ID returned by Supabase Auth. Resolve the role
-- on each request so removing an allow-list entry also affects existing sessions.
create function public.atithi_account_profile(caller_id uuid)
returns table (user_id uuid, role text)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, coalesce(a.role, 'guest')
  from atithi_private.profiles p
  join auth.users u on u.id = p.user_id
  left join atithi_private.role_allowlist a
    on a.email = lower(u.email)
    and u.email_confirmed_at is not null
    and exists (
      select 1 from auth.identities i
      where i.user_id = u.id and i.provider = 'google'
        and lower(i.identity_data->>'email') = a.email
        and i.identity_data->'email_verified' = 'true'::jsonb
    )
  where p.user_id = caller_id;
$$;
revoke all on function public.atithi_account_profile(uuid) from public, anon, authenticated;
grant execute on function public.atithi_account_profile(uuid) to service_role;
