-- Phase 18.2. Extend the existing membership authority with interval history.
-- Apply only as part of the coordinated account-role cutover after resolving conflicts.
-- Canonical account roles and cross-role transition guards are subsequent steps.
-- A single atomic statement keeps the lock through all DDL and supports CLI pipelining.
do $membership_migration$
begin
  lock table atithi_private.property_memberships in access exclusive mode;

  -- Refuse ambiguous existing effective roles and duplicate stored staff assignments.
  -- Preserve existing rows; do not pick a winning hotel or revoke an account automatically.
  if exists (
      select from atithi_private.active_memberships group by user_id
        having bool_or(role='owner') and bool_or(role in ('manager','receptionist'))
    ) or exists (
      select from atithi_private.property_memberships where role in ('manager','receptionist')
        group by user_id having count(*)>1
    ) or exists (
      select from atithi_private.verified_accounts group by email having count(distinct id)>1
    ) then
      raise sqlstate 'PT409' using message='Resolve conflicting account memberships before migration.';
  end if;

  alter table atithi_private.property_memberships
    add column id uuid not null default gen_random_uuid(),
    add column status text not null default 'active',
    add column joined_at timestamptz not null default statement_timestamp(),
    add column removed_at timestamptz,
    add column joined_at_estimated boolean not null default true;

  -- Existing accepted memberships have an auditable date when a matching event exists.
  -- Imported/older records without that evidence use the migration observation time.
  update atithi_private.property_memberships m
  set joined_at=last_accept.created_at,joined_at_estimated=false
  from (
    select distinct on (property_id,member_id) property_id,member_id,created_at,action
    from atithi_private.team_events
    where action in ('accept','revoke') and member_id is not null
    order by property_id,member_id,created_at desc,id desc
  ) last_accept
  where m.property_id=last_accept.property_id and m.user_id=last_accept.member_id and m.role<>'owner'
    and last_accept.action='accept';

  alter table atithi_private.property_memberships
    alter column joined_at_estimated set default false,
    drop constraint property_memberships_pkey,
    add primary key(id),
    add constraint membership_status_dates check (
      (status='active' and removed_at is null) or
      (status='removed' and removed_at is not null and removed_at>=joined_at)
    );

  create unique index property_memberships_active_pair_idx
    on atithi_private.property_memberships(property_id,user_id) where status='active';
  create unique index property_memberships_single_active_staff_idx
    on atithi_private.property_memberships(user_id) where status='active' and role in ('manager','receptionist');

  -- Keep the same exposed columns and dynamic verified legacy authority.
  -- Removed membership intervals never appear in authorization reads.
  create or replace view atithi_private.active_memberships as
  select * from atithi_private.legacy_owners
  union all
  select m.property_id,m.user_id,m.role from atithi_private.property_memberships m
  join atithi_private.verified_accounts v on v.id=m.user_id
  where m.status='active' and (
    m.property_id<>atithi_private.legacy_property()
    or (m.role<>'owner' and not exists (
      select from atithi_private.legacy_owners o where o.user_id=m.user_id
    ))
  );

  -- Preserve the public team wrapper and existing permission behavior; only membership
  -- persistence changes here. Account-wide role transitions follow in Phase 18.4.

  create or replace function atithi_private.atithi_team(caller_id uuid, operation text, payload jsonb)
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
        -- Preserve an obsolete legacy owner snapshot as history before accepting.
        -- The effective legacy owner check above still prevents overriding live access.
        begin
          update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp()
            where property_id=hotel and user_id=caller_id and role='owner' and status='active'
              and property_id=atithi_private.legacy_property();
          insert into atithi_private.property_memberships(property_id,user_id,role)
            values(hotel,caller_id,pending.role);
        exception when unique_violation then
          raise sqlstate 'PT409' using message='This account already has active staff access.';
        end;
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
        where property_id=hotel and user_id=target and role<>'owner' and status='active' for update;
      if not found or exists(select from atithi_private.active_memberships
        where property_id=hotel and user_id=target and role='owner') then
        raise sqlstate 'PT404' using message='Team member is unavailable or protected.';
      end if;
      if operation='change_role' then
        update atithi_private.property_memberships set role=requested_role
          where property_id=hotel and user_id=target and status='active';
      else
        update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp()
          where property_id=hotel and user_id=target and status='active';
      end if;
    else
      raise sqlstate 'PT400' using message='Invalid team action.';
    end if;
    insert into atithi_private.team_events(property_id,actor_id,action,invitation_id,member_id,previous_role,new_role)
      values(hotel,caller_id,operation,invitation,target,old_role,requested_role);
    return jsonb_build_object('ok',true);
  end;
  $$;
  revoke all on function atithi_private.atithi_team(uuid,text,jsonb) from public,anon,authenticated,service_role;
end;
$membership_migration$;
