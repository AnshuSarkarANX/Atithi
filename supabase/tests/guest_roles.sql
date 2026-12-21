begin;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  staff_id uuid:=gen_random_uuid();
  other_id uuid:=gen_random_uuid();
  hotel uuid:=gen_random_uuid();
  room_category uuid:=gen_random_uuid();
  room_type uuid;
  booking uuid;
  invite uuid;
  caller uuid;
  op text;
  arrival date:=(now() at time zone 'Asia/Kolkata')::date+10;
  selection jsonb;
  quote jsonb;
  summary jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[owner_id,staff_id,other_id]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (owner_id,staff_id,other_id);
  perform public.atithi_registration(owner_id,'create',jsonb_build_object('property_id',hotel,'details',jsonb_build_object('name','Role guest test','state','Assam','locality','Hill')));
  update atithi_private.properties set status='published',registration=registration||'{"policies":{"confirmation":"instant"}}' where id=hotel;
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(room_category,hotel,'Double',true,25);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,room_category,'101','Double',2,2000);
  select id into room_type from atithi_private.room_types where property_id=hotel;
  selection:=jsonb_build_object('slug','hotel-'||hotel::text,'check_in',arrival,'check_out',arrival+1,
    'guests',2,'name','Test','phone','9999999999','requests','',
    'choices',jsonb_build_array(jsonb_build_object('type',room_type,'adults',2,'children','[]'::jsonb,'plan','{}'::jsonb,'servings','{}'::jsonb)));
  quote:=public.atithi_checkout(staff_id,selection,null,null);
  booking:=(public.atithi_checkout(staff_id,selection,gen_random_uuid(),quote->>'version')->>'id')::uuid;
  perform public.atithi_payments(staff_id,'order',jsonb_build_object('id',booking));
  perform public.atithi_payments(null,'bind',jsonb_build_object('id',booking,'order','order_'||booking::text));
  perform public.atithi_team(owner_id,'invite',jsonb_build_object('property_id',hotel,'email',staff_id::text||'@example.invalid','role','manager'));
  select id into invite from atithi_private.property_invitations where property_id=hotel and email=staff_id::text||'@example.invalid';
  begin
    perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel,'invitation_id',invite));
    raise exception 'Active booking acknowledgement bypassed';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_team(staff_id,'accept',jsonb_build_object('property_id',hotel,'invitation_id',invite,'acknowledge_bookings',true));
  -- Existing provider order continues to reconcile after account conversion.
  perform public.atithi_payments(null,'capture',jsonb_build_object('order','order_'||booking::text,'payment','pay_'||booking::text,'currency','INR','paise',50000));
  insert into atithi_private.reservations(property_id,guest_id,request_id,payload,snapshot,version,expires_at,status)
    values(hotel,staff_id,gen_random_uuid(),selection,'{}','test',now()-interval '1 day','expired'),
      (hotel,other_id,gen_random_uuid(),selection,'{}','test',now()+interval '1 day','held');
  summary:=public.atithi_staff_active_stays(staff_id);
  if jsonb_array_length(summary)<>1 or summary->0->>'id'<>booking::text or
    summary->0->>'status'<>'confirmed' or summary->0 ? 'guest_email' or summary->0 ? 'stay' then
    raise exception 'Staff personal booking summary incorrect';
  end if;
  foreach caller in array array[owner_id,staff_id] loop
    begin perform public.atithi_checkout(caller,selection,null,null);
      raise exception 'Non-guest marketplace quote accepted';
    exception when sqlstate 'PT403' then null; end;
    begin perform public.atithi_checkout(caller,selection,gen_random_uuid(),quote->>'version');
      raise exception 'Non-guest marketplace hold accepted';
    exception when sqlstate 'PT403' then null; end;
    begin perform public.atithi_reserve(caller,'{}',null,null);
      raise exception 'Non-guest legacy quote accepted';
    exception when sqlstate 'PT403' then null; end;
    begin perform public.atithi_guest_stays(caller,booking);
      raise exception 'Non-guest booking history available';
    exception when sqlstate 'PT403' then null; end;
    foreach op in array array['order','lookup','preview','cancel'] loop
      begin perform public.atithi_payments(caller,op,jsonb_build_object('id',booking));
        raise exception 'Non-guest payment action % accepted',op;
      exception when sqlstate 'PT403' then null; end;
    end loop;
    begin perform public.atithi_messages(caller,'ask','{}');
      raise exception 'Non-guest inquiry accepted';
    exception when sqlstate 'PT403' then null; end;
  end loop;
  begin perform public.atithi_staff_active_stays(other_id);
    raise exception 'Guest can open staff projection';
  exception when sqlstate 'PT403' then null; end;
  if public.atithi_payments(staff_id,'ledger',jsonb_build_object('hotel',hotel))->0 is null then
    raise exception 'Staff hotel ledger denied';
  end if;
  perform public.atithi_team(owner_id,'revoke',jsonb_build_object('property_id',hotel,'member_id',staff_id));
  if public.atithi_guest_stays(staff_id,booking)->0->>'status'<>'confirmed' then
    raise exception 'Removed staff booking history lost';
  end if;
  if has_function_privilege('authenticated','public.atithi_staff_active_stays(uuid)','execute') then
    raise exception 'Direct browser RPC grant';
  end if;
end $$;
rollback;
