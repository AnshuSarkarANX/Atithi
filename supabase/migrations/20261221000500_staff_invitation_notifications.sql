-- Phase 18.6: persistent invitation notification state, including pre-signup invites.
alter table atithi_private.property_invitations
  add column created_at timestamptz,
  add column read_at timestamptz;
update atithi_private.property_invitations set created_at=expires_at-interval '7 days';
alter table atithi_private.property_invitations alter column created_at set default clock_timestamp(),
  alter column created_at set not null;


create function atithi_private.active_personal_stays(caller_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
begin
  return (select coalesce(jsonb_agg(item order by arrival,id),'[]') from (
    select b.check_in arrival,b.id,jsonb_build_object('id',b.id,'hotel',p.name,
      'check_in',b.check_in,'check_out',b.check_out,'status',b.status,'guests',b.guest_count) item
    from public.bookings b join atithi_private.properties p on p.id=b.property_id
    where b.guest_user_id=caller_id and b.check_out>=today and (
      b.status in ('awaiting_approval','confirmed') or
      (b.status='held' and b.hold_expires_at>statement_timestamp()))
    union all
    select (r.payload->>'check_in')::date,r.id,jsonb_build_object('id',r.id,'hotel',p.name,
      'check_in',r.payload->>'check_in','check_out',r.payload->>'check_out',
      'status',r.status,'guests',r.payload->'guests')
    from atithi_private.reservations r join atithi_private.properties p on p.id=r.property_id
    where r.guest_id=caller_id and (
      r.status in ('checked_in','partially_completed') or
      ((r.payload->>'check_out')::date>=today and (
        r.status='confirmed' or
        (r.status='held' and r.expires_at>statement_timestamp()) or
        (r.status='awaiting_approval' and r.decision_by>statement_timestamp()))))
  ) stays);
end;
$$;
revoke all on function atithi_private.active_personal_stays(uuid) from public,anon,authenticated,service_role;

create or replace function public.atithi_staff_active_stays(caller_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select from public.atithi_marketplace_account_profile(caller_id) p where p.role='staff') then
    raise sqlstate 'PT403' using message='Staff account required.';
  end if;
  return atithi_private.active_personal_stays(caller_id);
end;
$$;

-- The read-only preview can be opened only by the verified invited guest.
create function public.atithi_invitation_preview(caller_id uuid,invitation_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  result jsonb;
begin
  perform atithi_private.require_guest(caller_id);
  select jsonb_build_object(
    'id',i.id,'property_id',p.id,'name',p.name,'role',i.role,'expires_at',i.expires_at,
    'description',p.registration->>'description','kind',p.registration->>'kind',
    'location',concat_ws(', ',p.locality,nullif(p.registration->>'city',p.locality),p.registration->>'district',p.state),
    'address',p.registration->>'address','phone',p.registration->>'phone',
    'facilities',coalesce(p.registration->'facilities','[]'::jsonb),
    'cover_path',p.cover_path,
    'photos',coalesce((select jsonb_agg(photo order by photo) from (select distinct unnest(t.photos) photo
      from atithi_private.room_types t where t.property_id=p.id) gallery),'[]'::jsonb),
    'has_active_bookings',jsonb_array_length(atithi_private.active_personal_stays(caller_id))>0)
  into result
  from atithi_private.property_invitations i join atithi_private.properties p on p.id=i.property_id
  join atithi_private.verified_accounts v on v.id=caller_id and v.email=i.email
  where i.id=invitation_id and i.expires_at>clock_timestamp()
    and atithi_private.can_manage_team(i.invited_by,i.property_id);
  if result is null then raise sqlstate 'PT404' using message='Invitation is unavailable or expired.'; end if;
  return result;
end;
$$;
revoke all on function public.atithi_invitation_preview(uuid,uuid) from public,anon,authenticated;
grant execute on function public.atithi_invitation_preview(uuid,uuid) to service_role;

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
      if jsonb_array_length(atithi_private.active_personal_stays(caller_id))>0
        and payload->'acknowledge_bookings' is distinct from 'true'::jsonb then
        raise sqlstate 'PT409' using message='Review and acknowledge your active bookings before accepting.';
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


create or replace function public.atithi_messages(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid:=(payload->>'hotel')::uuid;
  target uuid:=(payload->>'id')::uuid;
  ref uuid:=(payload->>'booking')::uuid;
  token uuid:=(payload->>'request')::uuid;
  sender_email text;
  staff text;
  q atithi_private.questions%rowtype;
  page_no int:=coalesce((payload->>'page')::int,0);
  page_size int:=case when operation='unread' then 5 else 20 end;
  items jsonb;
  unread int;
  title text;
  account_role text;
begin
  if operation='ask' then
    perform atithi_private.require_guest(caller_id,true);
  end if;
  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  if hotel is null and account_role<>'guest' then
    if operation in ('badge','unread','history') then
      return jsonb_build_object('name',null,'unread',0,'more',false,'items','[]'::jsonb);
    end if;
    raise sqlstate 'PT403' using message='This action requires a guest account.';
  end if;
  select email into sender_email from atithi_private.verified_accounts where id=caller_id;
  if sender_email is null then raise sqlstate 'PT403' using message='Verified Google sign-in required.'; end if;
  if page_no not between 0 and 999999 then raise sqlstate 'PT400' using message='Invalid page.'; end if;
  if hotel is not null then
    select m.role,p.name into staff,title from atithi_private.active_memberships m
      join atithi_private.properties p on p.id=m.property_id where m.user_id=caller_id and m.property_id=hotel and p.status<>'draft';
    if staff is null then raise sqlstate 'PT403' using message='Hotel inbox access unavailable.'; end if;
  end if;
  if operation='ask' and hotel is null then
    if ref is not null then
      select property_id into hotel from atithi_private.reservations where id=ref and guest_id=caller_id;
    else
      select id into hotel from atithi_private.properties where slug=payload->>'slug' and status='published';
    end if;
    if hotel is null then raise sqlstate 'PT404' using message='Hotel or booking unavailable.'; end if;
    insert into atithi_private.questions(property_id,guest,sender,alternate,request,booking,message)
      values(hotel,caller_id,sender_email,payload->>'alternate',token,ref,payload->>'message')
      on conflict(guest,request) do nothing returning * into q;
    if not found then
      select * into strict q from atithi_private.questions where guest=caller_id and request=token;
      if q.property_id<>hotel or q.booking is distinct from ref or q.message<>payload->>'message'
        or q.alternate is distinct from payload->>'alternate' then
        raise sqlstate 'PT409' using message='Draft changed. Check your previous inquiry.';
      end if;
    else
      perform atithi_private.notify_hotel(hotel,'New inquiry',q.id,null,null,'team');
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation in ('answer','resolve_question') and hotel is not null then
    select * into q from atithi_private.questions where id=target and property_id=hotel for update;
    if not found then raise sqlstate 'PT404' using message='Inquiry unavailable.'; end if;
    if operation='answer' then
      if q.replied_by=caller_id and q.reply=payload->>'message' then return jsonb_build_object('id',q.id); end if;
      if q.resolved_at is not null or q.reply is not null then
        raise sqlstate 'PT409' using message='Already answered or resolved. Review latest inquiry.';
      end if;
      update atithi_private.questions set reply=payload->>'message',replied_at=clock_timestamp(),replied_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Hotel replied',q.id,null,q.guest,null);
    elsif q.resolved_at is null then
      update atithi_private.questions set resolved_at=clock_timestamp(),resolved_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Inquiry resolved',q.id,null,q.guest,null);
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation='open_alert' then
    if hotel is null then
      update atithi_private.property_invitations i set read_at=coalesce(read_at,clock_timestamp())
      where i.id=target and i.email=sender_email and i.expires_at>clock_timestamp()
        and atithi_private.can_manage_team(i.invited_by,i.property_id);
      if found then return jsonb_build_object('id',target); end if;
    end if;
    update atithi_private.alerts set read_at=coalesce(read_at,clock_timestamp()) where id=target and recipient=caller_id and
      ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
        (audience='manager' and staff in ('manager','owner')))));
    if not found then raise sqlstate 'PT404' using message='Notification unavailable.'; end if;
    return jsonb_build_object('id',target);
  elsif operation not in ('questions','unread','history','badge') then
    raise sqlstate 'PT400' using message='Invalid inbox action.';
  end if;
  select count(*) into unread from atithi_private.alerts where recipient=caller_id and read_at is null and
    ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
      (audience='manager' and staff in ('manager','owner')))));
  if hotel is null then
    unread := unread + (select count(*) from atithi_private.property_invitations i
      where i.email=sender_email and i.read_at is null and i.expires_at>clock_timestamp()
        and atithi_private.can_manage_team(i.invited_by,i.property_id));
  end if;
  if operation='questions' then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select i.id,p.name,i.booking,i.sender,i.alternate,i.message,i.reply,i.created_at,i.replied_at,i.resolved_at
      from atithi_private.questions i join atithi_private.properties p on p.id=i.property_id
      where ((hotel is null and i.guest=caller_id) or i.property_id=hotel) and (target is null or i.id=target)
      order by i.created_at desc,i.id limit page_size+1 offset page_no*page_size
    ) t;
  elsif operation in ('unread','history') then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select notice.* from (
        select a.id,p.name,a.kind,a.booking,a.question,a.deadline,a.created_at,a.delivery,null::uuid invitation
        from atithi_private.alerts a join atithi_private.properties p on p.id=a.property_id
        where a.recipient=caller_id and (a.read_at is null)=(operation='unread') and
          ((hotel is null and a.audience='guest') or (a.property_id=hotel and (a.audience='team' or
            (a.audience='manager' and staff in ('manager','owner')))))
        union all
        select i.id,p.name,'Staff invitation',null,null,i.expires_at,i.created_at,'in_app',i.id
        from atithi_private.property_invitations i join atithi_private.properties p on p.id=i.property_id
        where hotel is null and i.email=sender_email and (i.read_at is null)=(operation='unread')
          and i.expires_at>clock_timestamp() and atithi_private.can_manage_team(i.invited_by,i.property_id)
      ) notice order by notice.created_at desc,notice.id limit page_size+1 offset page_no*page_size
    ) t;
  end if;
  return jsonb_build_object('name',title,'unread',unread,'more',coalesce(jsonb_array_length(items)>page_size,false),
    'items',coalesce(items-page_size,'[]'));
end;
$$;

