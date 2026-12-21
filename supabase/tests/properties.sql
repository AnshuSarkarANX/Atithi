-- Run only against a database with the property foundation migration.
begin;
do $test$
declare
  original uuid := atithi_private.legacy_property();
  other uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  unit uuid := gen_random_uuid();
  meal uuid := gen_random_uuid();
  booking uuid := gen_random_uuid();
  inquiry uuid := gen_random_uuid();
  operator_id uuid := gen_random_uuid();
  email_address text := operator_id::text || '@example.invalid';
  today date := (now() at time zone 'Asia/Kolkata')::date;
  before_counts jsonb := public.atithi_foundation_status();
  result jsonb;
  relation regclass;
  browser text;
begin
  foreach browser in array array['anon','authenticated'] loop
    if has_function_privilege(browser,'public.atithi_foundation_status()','EXECUTE')
      or has_schema_privilege(browser,'atithi_private','USAGE') then
      raise exception 'Direct browser access';
    end if;
    foreach relation in array array['atithi_private.properties'::regclass,
      'atithi_private.property_memberships'::regclass,'atithi_private.room_types'::regclass,
      'atithi_private.booking_rooms'::regclass] loop
      if has_table_privilege(browser,relation,'SELECT,INSERT,UPDATE,DELETE')
        or not (select relrowsecurity from pg_class where oid=relation) then
        raise exception 'Missing protection on %',relation;
      end if;
    end loop;
  end loop;

  insert into auth.users(id,email,email_confirmed_at) values(operator_id,email_address,now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    values(operator_id,operator_id::text,'google',jsonb_build_object('email',email_address,'email_verified',true));
  insert into atithi_private.role_allowlist values(email_address,'owner');

  insert into atithi_private.properties(id,slug,name,locality,state)
    values(other,other::text,'Sample Inn','Tenga','Arunachal Pradesh');
  insert into atithi_private.inventory_settings(property_id,hold_minutes) values(other,15);
  insert into atithi_private.room_categories(property_id,id,name,advance_booking_enabled,advance_percent)
    values(other,category,'General',true,20);
  insert into public.rooms(property_id,id,category_id,code,name,capacity,nightly_rate_inr)
    values(other,unit,category,'PINE','Sample Room',2,1800);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(other,category,'TWIN','Matching type',2,1800);
  if (select count(distinct room_type_id) from public.rooms where property_id=other) <> 1 then
    raise exception 'Matching units should share one type';
  end if;
  update public.rooms set capacity=3 where property_id=other and code='TWIN';
  if (select count(distinct room_type_id) from public.rooms where property_id=other) <> 2 then
    raise exception 'Capacity edit did not split type';
  end if;
  insert into public.meal_options(property_id,id,code,name,price_per_serving_inr,category)
    values(other,meal,'BREAKFAST','Sample meal',50,'Breakfast');
  insert into public.bookings(property_id,id,room_id,guest_user_id,guest_name,guest_email,
    guest_count,check_in,check_out,nightly_rate_inr,status)
    values(other,booking,unit,operator_id,'Synthetic',email_address,2,today+7,today+9,1800,'awaiting_approval');
  update public.bookings set status='confirmed' where id=booking;
  insert into atithi_private.inquiries(property_id,id,sender_id,request_id,sender_email,message)
    values(other,inquiry,operator_id,gen_random_uuid(),email_address,'Synthetic question');
  if not exists(select from atithi_private.booking_rooms where booking_id=booking and property_id=other and room_id=unit)
    or not exists(select from atithi_private.notifications where booking_id=booking and property_id=other)
    then raise exception 'Dependent row lost property'; end if;

  begin
    update public.rooms set room_type_id=(select room_type_id from public.rooms where id=unit)
      where property_id=original and code='PINE';
    raise exception 'Foreign type accepted';
  exception when foreign_key_violation then null; end;
  begin
    update public.bookings set room_id=unit where id='30000000-0000-4000-8000-000000000001';
    raise exception 'Foreign room accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into atithi_private.notifications(property_id,recipient_id,kind,inquiry_id)
      values(original,operator_id,'inquiry_received',inquiry);
    raise exception 'Foreign inquiry accepted';
  exception when foreign_key_violation then null; end;
  begin
    perform public.atithi_owner_inventory(operator_id,jsonb_build_object(
      'kind','room','id',unit,'name','Overwritten','capacity',3,'nightly_rate_inr',9,'active',true));
    raise exception 'Foreign room edited';
  exception when no_data_found then null; end;
  begin
    perform public.atithi_communication(operator_id,'resolve',jsonb_build_object('id',inquiry));
    raise exception 'Foreign inquiry resolved';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.atithi_reserve(operator_id,jsonb_build_object(
      'room_id',unit,'check_in',today,'check_out',today+1,'guests',1,'meals','{}'::jsonb));
    raise exception 'Owner quote accepted';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_my_bookings(operator_id);
    raise exception 'Owner booking history available';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_communication(operator_id,'mine','{}');
    raise exception 'Owner guest inquiries available';
  exception when sqlstate 'PT403' then null; end;

  result := public.atithi_owner_inventory(operator_id);
  if result::text like '%'||other::text||'%' then raise exception 'Foreign inventory returned'; end if;
  result := public.atithi_availability(today,today+1,1);
  if result::text like '%'||unit::text||'%' or result::text like '%'||meal::text||'%'
    or public.atithi_foundation_status() <> before_counts
    or public.atithi_communication(operator_id,'owner_inquiries','{}')::text like '%'||inquiry::text||'%'
    or public.atithi_notification_page(operator_id,false,0) <> '[]'::jsonb
    or public.atithi_unread_notifications(operator_id) <> '{"unread_count":0}'::jsonb
    then raise exception 'Cross-property read'; end if;
end;
$test$;
rollback;
