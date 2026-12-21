begin;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  guest_id uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  hotel_a uuid:=gen_random_uuid();
  hotel_b uuid:=gen_random_uuid();
  guest_hotel uuid:=gen_random_uuid();
  blocked_hotel uuid:=gen_random_uuid();
  invite_id uuid;
  decision jsonb;
  payload jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[owner_id,other_id]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (owner_id,other_id);
  perform public.atithi_registration(owner_id,'create',jsonb_build_object('property_id',hotel_a,'details',jsonb_build_object('name','Owner A')));
  perform public.atithi_registration(owner_id,'create',jsonb_build_object('property_id',hotel_b,'details',jsonb_build_object('name','Owner B')));
  if (select role from public.atithi_marketplace_account_profile(owner_id))<>'owner' then
    raise exception 'First draft did not promote account';
  end if;
  -- Unknown email: invitation survives signup and requires verified recipient.
  payload:=jsonb_build_object('property_id',hotel_a,'email',guest_id::text||'@example.invalid','role','manager');
  perform public.atithi_team(owner_id,'invite',payload);
  select id into invite_id from atithi_private.property_invitations where property_id=hotel_a and email=guest_id::text||'@example.invalid';
  insert into auth.users(id,email,email_confirmed_at) values(guest_id,guest_id::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=guest_id;
  decision:=jsonb_build_object('property_id',hotel_a,'invitation_id',invite_id);
  if (select role from public.atithi_marketplace_account_profile(guest_id))<>'guest' or
    jsonb_array_length(public.atithi_team(guest_id,'read','{}')->'invitations')<>1 then
    raise exception 'First signup did not expose pending invitation';
  end if;
  if public.atithi_messages(guest_id,'badge','{}')->>'unread'<>'1' or
    public.atithi_messages(guest_id,'unread','{}')#>>'{items,0,invitation}'<>invite_id::text or
    public.atithi_invitation_preview(guest_id,invite_id)->>'name'<>'Owner A' then
    raise exception 'Invitation not visible after first signup';
  end if;
  begin
    perform public.atithi_invitation_preview(other_id,invite_id);
    raise exception 'Foreign invitation preview accepted';
  exception when sqlstate 'PT404' then null; end;
  perform public.atithi_messages(guest_id,'open_alert',jsonb_build_object('id',invite_id));
  if public.atithi_messages(guest_id,'badge','{}')->>'unread'<>'0' or
    public.atithi_messages(guest_id,'history','{}')#>>'{items,0,invitation}'<>invite_id::text then
    raise exception 'Invitation read state missing';
  end if;
  insert into atithi_private.suspensions values(owner_id);
  if public.atithi_team(guest_id,'read','{}')->'invitations'<>'[]'::jsonb then
    raise exception 'Suspended inviter visible';
  end if;
  begin
    perform public.atithi_invitation_preview(guest_id,invite_id);
    raise exception 'Suspended inviter preview visible';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.atithi_team(guest_id,'accept',decision);
    raise exception 'Suspended inviter authorized acceptance';
  exception when sqlstate 'PT404' then null; end;
  delete from atithi_private.suspensions where user_id=owner_id;
  insert into atithi_private.suspensions values(guest_id);
  begin
    perform public.atithi_team(guest_id,'accept',decision);
    raise exception 'Suspended recipient accepted invite';
  exception when sqlstate 'PT403' then null; end;
  delete from atithi_private.suspensions where user_id=guest_id;
  perform public.atithi_team(guest_id,'accept',decision);
  begin
    perform public.atithi_registration(guest_id,'create',jsonb_build_object('property_id',blocked_hotel,'details',jsonb_build_object('name','Forbidden')));
    raise exception 'Staff created hotel';
  exception when sqlstate 'PT403' then null; end;
  if exists(select from atithi_private.properties where id=blocked_hotel) or
    (select role from public.atithi_marketplace_account_profile(guest_id))<>'staff' then
    raise exception 'Failed registration left partial state';
  end if;
  perform public.atithi_team(owner_id,'revoke',jsonb_build_object('property_id',hotel_a,'member_id',guest_id));
  if (select role from public.atithi_marketplace_account_profile(guest_id))<>'guest' then
    raise exception 'Revocation did not restore guest role';
  end if;
  perform public.atithi_registration(guest_id,'create',jsonb_build_object('property_id',guest_hotel,'details',jsonb_build_object('name','Former staff owner')));
  if (select role from public.atithi_marketplace_account_profile(guest_id))<>'owner' then
    raise exception 'Removed staff could not become owner';
  end if;
  -- A pending invitation received while guest cannot be used after first draft.
  perform public.atithi_team(owner_id,'invite',payload||jsonb_build_object('property_id',hotel_b,'email',other_id::text||'@example.invalid'));
  select id into invite_id from atithi_private.property_invitations where property_id=hotel_b and email=other_id::text||'@example.invalid';
  perform public.atithi_registration(other_id,'create',jsonb_build_object('property_id',blocked_hotel,'details',jsonb_build_object('name','New owner')));
  begin
    perform public.atithi_team(other_id,'accept',jsonb_build_object('property_id',hotel_b,'invitation_id',invite_id));
    raise exception 'New owner accepted old staff invitation';
  exception when sqlstate 'PT409' then null; end;
  if not exists(select from atithi_private.property_invitations where id=invite_id) then
    raise exception 'Failed acceptance consumed invitation';
  end if;
  perform public.atithi_team(other_id,'decline',jsonb_build_object('property_id',hotel_b,'invitation_id',invite_id));
  if has_function_privilege('service_role','atithi_private.lock_account_role(uuid)','execute')
    or has_function_privilege('authenticated','atithi_private.can_manage_team(uuid,uuid)','execute') then
    raise exception 'Private account transition grants incorrect';
  end if;
end $$;
rollback;
