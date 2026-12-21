-- Phase 18.4. Serialize account role changes before taking a hotel lock.
-- Keep the role derived from memberships, so registration, acceptance and
-- removal commit authority and history in the same transaction.
create function atithi_private.lock_account_role(account_id uuid)
returns void language sql set search_path='' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('atithi-account-role:'||account_id::text,0));
$$;
revoke all on function atithi_private.lock_account_role(uuid) from public,anon,authenticated,service_role;

-- A stale, suspended or ambiguous inviter cannot authorize an invitation.
create function atithi_private.can_manage_team(account_id uuid,hotel_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.atithi_access_enabled(account_id)
    and exists(select from atithi_private.profiles p where p.user_id=account_id)
    and exists(select from atithi_private.active_memberships m
      where m.user_id=account_id and m.property_id=hotel_id and m.role='owner')
    and not exists(select from atithi_private.active_memberships m
      where m.user_id=account_id and m.role in ('manager','receptionist'))
    and not exists(select from atithi_private.verified_accounts v
      join atithi_private.verified_accounts other on other.email=v.email and other.id<>v.id
      where v.id=account_id);
$$;
revoke all on function atithi_private.can_manage_team(uuid,uuid) from public,anon,authenticated,service_role;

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
  account_role text;
  recipient uuid;
  old_role text;
  pending atithi_private.property_invitations%rowtype;
  result jsonb;
begin
  -- All role-changing operations take the affected account lock before a hotel lock.
  -- Registration uses the same lock, even when creating a different hotel.
  if operation in ('accept','decline') then
    perform atithi_private.lock_account_role(caller_id);
  elsif operation in ('revoke','change_role') and target is not null then
    perform atithi_private.lock_account_role(target);
  elsif operation='invite' then
    select v.id into recipient from atithi_private.verified_accounts v where v.email=address
      order by v.id limit 1;
    if recipient is not null then
      perform atithi_private.lock_account_role(recipient);
    end if;
  end if;

  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  select email into verified_email from atithi_private.verified_accounts where id=caller_id;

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
          and atithi_private.can_manage_team(i.invited_by,i.property_id))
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
    if not found then
      if operation='accept' and exists(select from atithi_private.team_events e
        where e.property_id=hotel and e.invitation_id=invitation and e.actor_id=caller_id
          and e.action='accept') then
        raise sqlstate 'PT409' using message='Invitation already used. Refresh your hotel access.';
      end if;
      raise sqlstate 'PT404' using message='Invitation is unavailable or expired.';
    end if;
    if not atithi_private.can_manage_team(pending.invited_by,hotel) then
      raise sqlstate 'PT404' using message='Invitation is unavailable or expired.';
    end if;
    if operation='accept' then
      if account_role<>'guest' then
        raise sqlstate 'PT409' using message='Only guest accounts can accept staff invitations.';
      end if;
      target := caller_id;
      requested_role := pending.role;
      -- Preserve an obsolete legacy owner snapshot as history before accepting.
      -- The effective legacy owner check above still prevents overriding live access.
      begin
        update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp()
          where property_id=hotel and user_id=caller_id and role='owner' and status='active'
            and property_id=atithi_private.legacy_property();
        insert into atithi_private.property_memberships(property_id,user_id,role,joined_at)
          values(hotel,caller_id,pending.role,clock_timestamp());
      exception when unique_violation then
        raise sqlstate 'PT409' using message='This account already has active staff access.';
      end;
    end if;
    delete from atithi_private.property_invitations where id=invitation;
  elsif account_role<>'owner' or access_role is distinct from 'owner' then
    raise sqlstate 'PT403' using message='Only a hotel owner can manage the team.';
  elsif operation in ('invite','change_role') and
    (requested_role is null or requested_role not in ('manager','receptionist')) then
    raise sqlstate 'PT400' using message='Choose manager or receptionist.';
  elsif operation='invite' then
    if address is null or length(address)>254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      raise sqlstate 'PT400' using message='Enter a valid email address.';
    end if;
    if recipient is not null then
      begin
        if not exists(select from public.atithi_marketplace_account_profile(recipient) p where p.role='guest') then
          raise sqlstate 'PT409';
        end if;
      exception when sqlstate 'PT403' or sqlstate 'PT409' then
        raise sqlstate 'PT409' using message='This account cannot receive a staff invitation.';
      end;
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
  insert into atithi_private.team_events(property_id,actor_id,action,invitation_id,member_id,previous_role,new_role,created_at)
    values(hotel,caller_id,operation,invitation,target,old_role,requested_role,clock_timestamp());
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function atithi_private.atithi_team(uuid,text,jsonb) from public,anon,authenticated,service_role;

create or replace function public.atithi_registration(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid := (payload->>'property_id')::uuid;
  saved jsonb;
  optional jsonb := payload->'details';
  section_name text;
  dish jsonb;
  account_role text;
begin
  if operation='create' then
    perform atithi_private.lock_account_role(caller_id);
  end if;
  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  if account_role='staff' then
    raise sqlstate 'PT403' using message='Staff accounts cannot register hotels. Sign in with a separate owner account.';
  end if;
  if operation <> 'complete' then
    return atithi_private.atithi_registration(caller_id,operation,payload);
  end if;
  -- The underlying read verifies the owner and locks the property through commit.
  saved := atithi_private.atithi_registration(caller_id,'read',payload);
  if saved->>'status'='draft' or saved->>'revision' is distinct from payload->>'revision' then
    raise sqlstate 'PT409' using message='Reload this listing before continuing.';
  end if;
  select key into section_name from jsonb_object_keys(optional) key;
  if section_name is null or section_name not in ('facilities','meal','policies') or optional-section_name <> '{}' then
    raise sqlstate 'PT400' using message='Choose one profile section.';
  end if;
  if exists(select from atithi_private.profile_milestones where property_id=hotel and section=section_name) then
    raise sqlstate 'PT409' using message='This section is already complete. Return to the dashboard.';
  end if;
  dish := optional->'meal';
  if dish->>'name' is not null then
    insert into public.meal_options(property_id,code,name,category,price_per_serving_inr)
      values(hotel,'FIRST',dish->>'name',dish->>'category',(dish->>'price')::numeric);
  end if;
  if section_name='policies' and hotel<>atithi_private.legacy_property() then
    update atithi_private.room_categories set advance_percent=(optional->'policies'->>'advance')::numeric
      where property_id=hotel and name=saved->'details'->>'room_type';
  end if;
  update atithi_private.properties set registration=registration||optional,revision=revision+1 where id=hotel;
  return atithi_private.atithi_registration(caller_id,'read',payload);
end;
$$;
revoke all on function public.atithi_registration(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_registration(uuid,text,jsonb) to service_role;

