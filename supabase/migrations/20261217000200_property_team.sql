-- Team access is independent of personal guest access. Only the Edge Function
-- may supply caller_id after validating the bearer token with Supabase Auth.
create view atithi_private.verified_accounts as
select u.id, lower(u.email) as email
from auth.users u
where u.email_confirmed_at is not null and exists (
  select from auth.identities i where i.user_id=u.id and i.provider='google'
    and lower(i.identity_data->>'email')=lower(u.email)
    and i.identity_data->'email_verified'='true'::jsonb
);

create view atithi_private.legacy_owners as
select atithi_private.legacy_property() as property_id, v.id as user_id, 'owner'::text as role
from atithi_private.verified_accounts v
join atithi_private.role_allowlist a on a.email=v.email and a.role='owner';

-- Reconcile Phase 02 imports. Never authorize from the stored owner snapshot.
delete from atithi_private.property_memberships m
where m.property_id=atithi_private.legacy_property() and m.role='owner'
  and not exists (select from atithi_private.legacy_owners o where o.user_id=m.user_id);
insert into atithi_private.property_memberships(property_id,user_id,role)
select property_id,user_id,role from atithi_private.legacy_owners
on conflict(property_id,user_id) do update set role='owner';

create view atithi_private.active_memberships as
select * from atithi_private.legacy_owners
union all
select m.property_id,m.user_id,m.role from atithi_private.property_memberships m
join atithi_private.verified_accounts v on v.id=m.user_id
where m.property_id<>atithi_private.legacy_property()
   or (m.role<>'owner' and not exists (
     select from atithi_private.legacy_owners o where o.user_id=m.user_id
   ));

create table atithi_private.property_invitations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references atithi_private.properties,
  email text not null check (email=lower(btrim(email)) and length(email)<=254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  role text not null check (role in ('manager','receptionist')),
  invited_by uuid not null references auth.users,
  expires_at timestamptz not null default (now()+interval '7 days'),
  unique(property_id,email)
);
create index property_invitations_email_idx on atithi_private.property_invitations(email,expires_at);
create table atithi_private.team_events (
  id bigint generated always as identity primary key,
  property_id uuid not null references atithi_private.properties,
  actor_id uuid not null,
  action text not null check (action in ('invite','accept','decline','cancel','change_role','revoke')),
  invitation_id uuid,
  member_id uuid,
  previous_role text,
  new_role text,
  created_at timestamptz not null default now()
);
create index team_events_property_idx on atithi_private.team_events(property_id,created_at desc);
alter table atithi_private.property_invitations enable row level security;
alter table atithi_private.team_events enable row level security;
revoke all on atithi_private.property_invitations, atithi_private.team_events,
  atithi_private.verified_accounts, atithi_private.legacy_owners, atithi_private.active_memberships
  from public, anon, authenticated, service_role;

create function public.atithi_team(caller_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid := (payload->>'property_id')::uuid;
  target uuid := (payload->>'member_id')::uuid;
  invitation uuid := (payload->>'invitation_id')::uuid;
  requested_role text := payload->>'role';
  address text := lower(btrim(payload->>'email'));
  verified_email text;
  access_role text;
  old_role text;
  pending atithi_private.property_invitations%rowtype;
  result jsonb;
begin
  select email into verified_email from atithi_private.verified_accounts where id=caller_id;
  if verified_email is null then
    raise sqlstate 'PT403' using message='A verified Google account is required.';
  end if;

  -- Serialize decisions for each hotel. An invite is consumed at most once.
  if operation <> 'read' then
    perform 1 from atithi_private.properties where id=hotel for update;
  end if;
  select role into access_role from atithi_private.active_memberships
    where property_id=hotel and user_id=caller_id;

  if operation='read' then
    if hotel is not null and access_role is null then
      raise sqlstate 'PT403' using message='You no longer have access to this hotel.';
    end if;
    result := jsonb_build_object(
      'hotels', (select coalesce(jsonb_agg(jsonb_build_object(
        'id',p.id,'name',p.name,'locality',p.locality,'role',m.role) order by p.name,p.id),'[]')
        from atithi_private.active_memberships m join atithi_private.properties p on p.id=m.property_id
        where m.user_id=caller_id),
      'invitations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id',i.id,'property_id',p.id,'name',p.name,'role',i.role,'expires_at',i.expires_at)
        order by i.expires_at,i.id),'[]')
        from atithi_private.property_invitations i join atithi_private.properties p on p.id=i.property_id
        where i.email=verified_email and i.expires_at>clock_timestamp()
          and exists (select from atithi_private.active_memberships a
            where a.property_id=i.property_id and a.user_id=i.invited_by and a.role='owner'))
    );
    if access_role='owner' then
      result := result || jsonb_build_object(
        'members',(select coalesce(jsonb_agg(jsonb_build_object(
          'id',a.user_id,'email',u.email,'role',a.role) order by u.email),'[]')
          from atithi_private.active_memberships a join auth.users u on u.id=a.user_id
          where a.property_id=hotel),
        'pending',(select coalesce(jsonb_agg(jsonb_build_object(
          'id',i.id,'email',i.email,'role',i.role,'expires_at',i.expires_at) order by i.email),'[]')
          from atithi_private.property_invitations i where i.property_id=hotel and i.expires_at>clock_timestamp())
      );
    end if;
    return result;
  end if;

  if operation in ('accept','decline') then
    select * into pending from atithi_private.property_invitations
      where id=invitation and property_id=hotel and email=verified_email
        and expires_at>clock_timestamp() for update;
    if not found or not exists (select from atithi_private.active_memberships
        where property_id=hotel and user_id=pending.invited_by and role='owner') then
      raise sqlstate 'PT404' using message='Invitation is unavailable or expired.';
    end if;
    if operation='accept' then
      if access_role is not null then
        raise sqlstate 'PT409' using message='You already have hotel access.';
      end if;
      target := caller_id;
      requested_role := pending.role;
      insert into atithi_private.property_memberships(property_id,user_id,role)
        values(hotel,caller_id,pending.role)
        on conflict(property_id,user_id) do update set role=excluded.role
          where property_memberships.property_id=atithi_private.legacy_property()
            and property_memberships.role='owner';
      if not found then raise sqlstate 'PT409' using message='Membership already exists.'; end if;
    end if;
    delete from atithi_private.property_invitations where id=invitation;
  elsif access_role is distinct from 'owner' then
    raise sqlstate 'PT403' using message='Only a hotel owner can manage the team.';
  elsif operation in ('invite','change_role') and
    (requested_role is null or requested_role not in ('manager','receptionist')) then
    raise sqlstate 'PT400' using message='Choose manager or receptionist.';
  elsif operation='invite' then
    if address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      raise sqlstate 'PT400' using message='Enter a valid email address.';
    end if;
    if exists(select from atithi_private.active_memberships a join auth.users u on u.id=a.user_id
      where a.property_id=hotel and lower(u.email)=address) then
      raise sqlstate 'PT409' using message='This account already has access.';
    end if;
    delete from atithi_private.property_invitations where property_id=hotel and email=address
      and expires_at<=clock_timestamp();
    insert into atithi_private.property_invitations(property_id,email,role,invited_by)
      values(hotel,address,requested_role,caller_id)
      on conflict(property_id,email) do nothing returning id into invitation;
    if not found then raise sqlstate 'PT409' using message='An invitation is already pending.'; end if;
  elsif operation='cancel' then
    delete from atithi_private.property_invitations where property_id=hotel and id=invitation;
    if not found then raise sqlstate 'PT404' using message='Invitation no longer available.'; end if;
  elsif operation in ('change_role','revoke') then
    select role into old_role from atithi_private.property_memberships
      where property_id=hotel and user_id=target and role<>'owner' for update;
    if not found or exists(select from atithi_private.active_memberships
      where property_id=hotel and user_id=target and role='owner') then
      raise sqlstate 'PT404' using message='Team member is unavailable or protected.';
    end if;
    if operation='change_role' then
      update atithi_private.property_memberships set role=requested_role where property_id=hotel and user_id=target;
    else
      delete from atithi_private.property_memberships where property_id=hotel and user_id=target;
    end if;
  else
    raise sqlstate 'PT400' using message='Invalid team action.';
  end if;
  insert into atithi_private.team_events(property_id,actor_id,action,invitation_id,member_id,previous_role,new_role)
    values(hotel,caller_id,operation,invitation,target,old_role,requested_role);
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;
