begin;
do $$
declare
  guest_id uuid:=gen_random_uuid();
  owner_id uuid:=gen_random_uuid();
  staff_id uuid:=gen_random_uuid();
  legacy_id uuid:=gen_random_uuid();
  duplicate_id uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  hotel_a uuid:=gen_random_uuid();
  hotel_b uuid:=gen_random_uuid();
  legacy_hotel uuid:=atithi_private.legacy_property();
  item jsonb;
  question jsonb;
  forged_notice uuid;
  client_role text;
begin
  foreach client_role in array array['anon','authenticated'] loop
    if has_function_privilege(client_role,'public.atithi_marketplace_account_profile(uuid)','execute') or
      has_function_privilege(client_role,'atithi_private.has_legacy_owner_access(uuid)','execute') then
      raise exception 'Direct account access granted';
    end if;
  end loop;
  if has_function_privilege('service_role','atithi_private.has_legacy_owner_access(uuid)','execute') or
    not has_function_privilege('service_role','public.atithi_marketplace_account_profile(uuid)','execute') then
    raise exception 'Account RPC service grants invalid';
  end if;
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    select id,id::text||'@example.invalid',now(),'{"role":"owner"}'::jsonb
    from unnest(array[guest_id,owner_id,staff_id,legacy_id,outsider]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (guest_id,owner_id,staff_id,legacy_id);
  insert into atithi_private.properties(id,slug,name) values(hotel_a,hotel_a::text,'Role A'),(hotel_b,hotel_b::text,'Role B');
  insert into atithi_private.property_memberships(property_id,user_id,role) values
    (hotel_a,owner_id,'owner'),(hotel_b,owner_id,'owner'),(hotel_a,staff_id,'manager');
  insert into atithi_private.role_allowlist values(legacy_id::text||'@example.invalid','owner');

  select to_jsonb(p) into item from public.atithi_marketplace_account_profile(guest_id) p;
  if item is distinct from jsonb_build_object('user_id',guest_id,'role','guest','assigned_hotel_id',null,'designation',null,'legacy_owner',false) then
    raise exception 'Guest role or projection incorrect';
  end if;
  select to_jsonb(p) into item from public.atithi_marketplace_account_profile(owner_id) p;
  if item is distinct from jsonb_build_object('user_id',owner_id,'role','owner','assigned_hotel_id',null,'designation',null,'legacy_owner',false) then
    raise exception 'Multi-hotel owner role incorrect';
  end if;
  select to_jsonb(p) into item from public.atithi_marketplace_account_profile(staff_id) p;
  if item is distinct from jsonb_build_object('user_id',staff_id,'role','staff','assigned_hotel_id',hotel_a,'designation','manager','legacy_owner',false) then
    raise exception 'Staff assignment incorrect';
  end if;
  update atithi_private.property_memberships set role='receptionist' where user_id=staff_id;
  if (select designation from public.atithi_marketplace_account_profile(staff_id)) is distinct from 'receptionist' then
    raise exception 'Designation change did not take effect';
  end if;
  if not (select legacy_owner from public.atithi_marketplace_account_profile(legacy_id)) or
    (select role from public.atithi_account_profile(legacy_id)) is distinct from 'owner' then
    raise exception 'Legacy owner authority not preserved';
  end if;
  -- New marketplace owner cannot operate a legacy property through old RPCs.
  begin
    perform public.atithi_owner_inventory(owner_id,null);
    raise exception 'V2 owner received legacy inventory';
  exception when insufficient_privilege then null; end;
  begin
    perform public.atithi_owner_inventory(owner_id,'{"kind":"category","name":"Forbidden","advance_booking_enabled":true,"advance_percent":"25"}');
    raise exception 'V2 owner modified legacy inventory';
  exception when insufficient_privilege then null; end;
  if public.atithi_owner_inventory(legacy_id,null) is null then raise exception 'Legacy owner inventory withheld'; end if;

  question:=public.atithi_communication(guest_id,'create',jsonb_build_object('request_id',gen_random_uuid(),'message','Synthetic inquiry','contact_email',null));
  if not exists(select from atithi_private.notifications where recipient_id=legacy_id and kind='inquiry_received' and inquiry_id=(question->>'id')::uuid) or
    exists(select from atithi_private.notifications where recipient_id=owner_id and inquiry_id=(question->>'id')::uuid) then
    raise exception 'Legacy owner notification recipients incorrect';
  end if;
  begin
    perform public.atithi_communication(owner_id,'owner_inquiries',question);
    raise exception 'V2 owner read legacy inbox';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_communication(owner_id,'reply',question||'{"reply":"Forbidden"}');
    raise exception 'V2 owner replied to legacy inquiry';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_communication(owner_id,'resolve',question);
    raise exception 'V2 owner resolved legacy inquiry';
  exception when sqlstate 'PT403' then null; end;
  insert into atithi_private.notifications(property_id,recipient_id,kind,inquiry_id)
    values(legacy_hotel,owner_id,'inquiry_received',(question->>'id')::uuid) returning id into forged_notice;
  if public.atithi_unread_notifications(owner_id) <> '{"unread_count":0}'::jsonb or
    public.atithi_notification_page(owner_id,false,0)<>'[]'::jsonb or
    public.atithi_communication(owner_id,'notifications','{}')<>'[]'::jsonb then raise exception 'Forbidden legacy notification visible'; end if;
  begin
    perform public.atithi_communication(owner_id,'read',jsonb_build_object('id',forged_notice));
    raise exception 'V2 owner marked legacy alert read';
  exception when sqlstate 'PT404' then null; end;
  update atithi_private.notifications set read_at=now() where id=forged_notice;
  if public.atithi_notification_page(owner_id,true,0)<>'[]'::jsonb then raise exception 'Forbidden read history visible'; end if;
  if public.atithi_unread_notifications(legacy_id) <> '{"unread_count":1}'::jsonb or
    jsonb_array_length(public.atithi_communication(legacy_id,'owner_inquiries',question))<>1 then raise exception 'Legacy owner reads lost'; end if;
  perform public.atithi_communication(legacy_id,'reply',question||'{"reply":"Permitted"}');

  -- Verified role conflicts fail closed until exclusive transactional writes are activated.
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel_b,staff_id,'owner');
  begin
    perform public.atithi_marketplace_account_profile(staff_id);
    raise exception 'Mixed role resolved silently';
  exception when sqlstate 'PT409' then null; end;
  update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where property_id=hotel_b and user_id=staff_id;
  update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where property_id=hotel_a and user_id=staff_id;
  if (select role from public.atithi_marketplace_account_profile(staff_id)) is distinct from 'guest' then raise exception 'Removed staff retained role'; end if;
  update atithi_private.role_allowlist set role='staff' where email=legacy_id::text||'@example.invalid';
  if (select role from public.atithi_account_profile(legacy_id)) is distinct from 'guest' then raise exception 'Unassigned legacy staff is not guest'; end if;
  begin
    perform public.atithi_owner_inventory(legacy_id,null);
    raise exception 'Revoked legacy owner persisted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.atithi_marketplace_account_profile(outsider);
    raise exception 'Unverified account received profile';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_marketplace_account_profile(gen_random_uuid());
    raise exception 'Unknown account received profile';
  exception when sqlstate 'PT403' then null; end;
  insert into atithi_private.suspensions(user_id) values(owner_id);
  begin
    perform public.atithi_marketplace_account_profile(owner_id);
    raise exception 'Suspended account received profile';
  exception when sqlstate 'PT403' then null; end;
  update atithi_private.role_allowlist set role='owner' where email=legacy_id::text||'@example.invalid';
  insert into atithi_private.suspensions(user_id) values(legacy_id);
  begin
    perform public.atithi_owner_inventory(legacy_id,null);
    raise exception 'Suspended legacy owner received inventory';
  exception when insufficient_privilege then null; end;
  insert into auth.users(id,email,email_confirmed_at) values(duplicate_id,guest_id::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data) values(duplicate_id,duplicate_id::text,'google',jsonb_build_object('email',guest_id::text||'@example.invalid','email_verified',true));
  begin
    perform public.atithi_marketplace_account_profile(guest_id);
    raise exception 'Duplicate verified identity resolved silently';
  exception when sqlstate 'PT409' then null; end;
end $$;
rollback;
