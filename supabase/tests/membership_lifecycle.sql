begin;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  staff_id uuid:=gen_random_uuid();
  hotel_a uuid:=gen_random_uuid();
  hotel_b uuid:=gen_random_uuid();
  old_id uuid;
  fresh_id uuid;
  invitation_id uuid;
  invite_a jsonb;
  invite_b jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[owner_id,staff_id]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (owner_id,staff_id);
  insert into atithi_private.properties(id,slug,name) values(hotel_a,hotel_a::text,'Lifecycle A'),(hotel_b,hotel_b::text,'Lifecycle B');
  insert into atithi_private.property_memberships(property_id,user_id,role)
    values(hotel_a,owner_id,'owner'),(hotel_b,owner_id,'owner');
  if (select count(*) from atithi_private.active_memberships where user_id=owner_id)<>2 then
    raise exception 'Owner multi-property membership failed';
  end if;
  invite_a:=jsonb_build_object('property_id',hotel_a,'email',staff_id::text||'@example.invalid','role','manager');
  invite_b:=invite_a||jsonb_build_object('property_id',hotel_b,'role','receptionist');
  perform public.atithi_team(owner_id,'invite',invite_a);
  perform public.atithi_team(owner_id,'invite',invite_b);
  select id into invitation_id from atithi_private.property_invitations where property_id=hotel_a and email=staff_id::text||'@example.invalid';
  perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel_a,'invitation_id',invitation_id));
  select id into old_id from atithi_private.property_memberships where property_id=hotel_a and user_id=staff_id and status='active';
  if old_id is null or exists(select from atithi_private.property_memberships where id=old_id and (removed_at is not null or joined_at_estimated)) then
    raise exception 'New membership interval is invalid';
  end if;
  begin
    perform public.atithi_team(owner_id,'invite',invite_b);
    raise exception 'Staff account invited again';
  exception when sqlstate 'PT409' then null; end;
  select id into invitation_id from atithi_private.property_invitations where property_id=hotel_b and email=staff_id::text||'@example.invalid';
  begin
    perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel_b,'invitation_id',invitation_id));
    raise exception 'Accepted second active staff membership';
  exception when sqlstate 'PT409' then null; end;
  if not exists(select from atithi_private.property_invitations where id=invitation_id) then raise exception 'Failed accept consumed invitation'; end if;
  begin
    insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel_b,staff_id,'receptionist');
    raise exception 'Direct second staff membership accepted';
  exception when unique_violation then null; end;
  begin
    update atithi_private.property_memberships set status='removed' where id=old_id;
    raise exception 'Removed without timestamp';
  exception when check_violation then null; end;
  perform public.atithi_team(owner_id,'revoke',jsonb_build_object('property_id',hotel_a,'member_id',staff_id));
  if exists(select from atithi_private.active_memberships where user_id=staff_id) or not exists(
    select from atithi_private.property_memberships where id=old_id and status='removed' and removed_at>=joined_at
  ) then raise exception 'Revocation history or active authorization incorrect'; end if;
  perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel_b,'invitation_id',invitation_id));
  if not exists(select from atithi_private.active_memberships where property_id=hotel_b and user_id=staff_id and role='receptionist') then
    raise exception 'Reassignment after removal failed';
  end if;
  perform public.atithi_team(owner_id,'revoke',jsonb_build_object('property_id',hotel_b,'member_id',staff_id));
  perform public.atithi_team(owner_id,'invite',invite_a);
  select id into invitation_id from atithi_private.property_invitations where property_id=hotel_a and email=staff_id::text||'@example.invalid';
  perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel_a,'invitation_id',invitation_id));
  select id into fresh_id from atithi_private.property_memberships where property_id=hotel_a and user_id=staff_id and status='active';
  if fresh_id is null or fresh_id=old_id or (select count(*) from atithi_private.property_memberships where user_id=staff_id)<>3 then
    raise exception 'Rejoining did not retain separate membership history';
  end if;
  perform public.atithi_team(owner_id,'change_role',jsonb_build_object('property_id',hotel_a,'member_id',staff_id,'role','receptionist'));
  if not exists(select from atithi_private.property_memberships where id=old_id and role='manager' and status='removed') or
    not exists(select from atithi_private.property_memberships where id=fresh_id and role='receptionist' and status='active') then
    raise exception 'Role change modified historical interval';
  end if;
  update auth.users set email_confirmed_at=null where id=staff_id;
  if exists(select from atithi_private.active_memberships where user_id=staff_id) then raise exception 'Unverified membership granted access'; end if;
  if has_table_privilege('authenticated','atithi_private.property_memberships','select') or
    has_table_privilege('anon','atithi_private.active_memberships','select') or
    has_function_privilege('service_role','atithi_private.atithi_team(uuid,text,jsonb)','execute') then
    raise exception 'Membership private grants invalid';
  end if;
end $$;
rollback;
