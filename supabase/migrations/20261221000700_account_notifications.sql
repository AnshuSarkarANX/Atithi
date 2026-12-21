-- Unified role-scoped notification feed. Existing inquiry actions remain unchanged.
create function atithi_private.account_alert_visible(caller_id uuid, account_role text, property uuid, audience text, selected uuid)
returns boolean language sql stable set search_path='' as $$
  select (selected is null and account_role='guest' and audience='guest') or
    (account_role in ('owner','staff') and (selected is null or selected=property) and exists (
      select from atithi_private.active_memberships m
      join atithi_private.properties p on p.id=m.property_id
      where m.user_id=caller_id and m.property_id=property and p.status<>'draft'
        and (audience='team' or (audience='manager' and m.role in ('owner','manager')))
    ));
$$;
revoke all on function atithi_private.account_alert_visible(uuid,text,uuid,text,uuid) from public,anon,authenticated,service_role;

create function public.atithi_account_alerts(caller_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  selected uuid:=(payload->>'hotel')::uuid;
  target uuid:=(payload->>'id')::uuid;
  account_role text;
  sender_email text;
  page_no int:=coalesce((payload->>'page')::int,0);
  page_size int:=case when operation='unread' then 5 else 20 end;
  title text;
  items jsonb;
  unread int;
begin
  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  select email into sender_email from atithi_private.verified_accounts where id=caller_id;
  if sender_email is null or account_role is null then raise sqlstate 'PT403' using message='Verified Google sign-in required.'; end if;
  if selected is not null then
    select p.name into title from atithi_private.active_memberships m
      join atithi_private.properties p on p.id=m.property_id
      where m.user_id=caller_id and m.property_id=selected and p.status<>'draft';
    if title is null then raise sqlstate 'PT403' using message='Hotel inbox access unavailable.'; end if;
  end if;
  if page_no not between 0 and 999999 then raise sqlstate 'PT400' using message='Invalid page.'; end if;
  if operation='open_alert' then
    if selected is null and account_role='guest' then
      update atithi_private.property_invitations i set read_at=coalesce(read_at,clock_timestamp())
        where i.id=target and i.email=sender_email and i.expires_at>clock_timestamp()
          and atithi_private.can_manage_team(i.invited_by,i.property_id);
      if found then return jsonb_build_object('id',target); end if;
    end if;
    update atithi_private.alerts a set read_at=coalesce(read_at,clock_timestamp())
      where a.id=target and a.recipient=caller_id and
        atithi_private.account_alert_visible(caller_id,account_role,a.property_id,a.audience,selected);
    if not found then raise sqlstate 'PT404' using message='Notification unavailable.'; end if;
    return jsonb_build_object('id',target);
  elsif operation not in ('all','unread','history','badge') then
    raise sqlstate 'PT400' using message='Invalid notification action.';
  end if;
  select count(*) into unread from atithi_private.alerts a where a.recipient=caller_id and a.read_at is null
    and atithi_private.account_alert_visible(caller_id,account_role,a.property_id,a.audience,selected);
  if selected is null and account_role='guest' then
    unread:=unread+(select count(*) from atithi_private.property_invitations i
      where i.email=sender_email and i.read_at is null and i.expires_at>clock_timestamp()
        and atithi_private.can_manage_team(i.invited_by,i.property_id));
  end if;
  if operation<>'badge' then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select notice.* from (
        select a.id,p.name,a.property_id,a.kind,a.booking,a.question,a.deadline,a.created_at,a.delivery,a.read_at,null::uuid invitation
        from atithi_private.alerts a join atithi_private.properties p on p.id=a.property_id
        where a.recipient=caller_id and
          atithi_private.account_alert_visible(caller_id,account_role,a.property_id,a.audience,selected)
        union all
        select i.id,p.name,i.property_id,'Staff invitation',null,null,i.expires_at,i.created_at,'in_app',i.read_at,i.id
        from atithi_private.property_invitations i join atithi_private.properties p on p.id=i.property_id
        where selected is null and account_role='guest' and i.email=sender_email
          and i.expires_at>clock_timestamp() and atithi_private.can_manage_team(i.invited_by,i.property_id)
      ) notice where operation='all' or (read_at is null)=(operation='unread')
      order by notice.created_at desc,notice.id limit page_size+1 offset page_no*page_size
    ) t;
  end if;
  return jsonb_build_object('name',title,'unread',unread,'more',coalesce(jsonb_array_length(items)>page_size,false),
    'items',coalesce(items-page_size,'[]'));
end;
$$;
revoke all on function public.atithi_account_alerts(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_account_alerts(uuid,text,jsonb) to service_role;
