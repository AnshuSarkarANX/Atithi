begin;
do $$
declare
  policy jsonb := '{"max_adults":3,"max_children":2,"max_total":4,"included_adults":1,"free_through":5,"adult_from":12,"infants_allowed":true,"extra_adult":"250.00","paid_child":"100.00"}';
  room jsonb;
  hotel uuid:=gen_random_uuid();
  category uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  room_type uuid;
  stay jsonb;
  quote jsonb;
  day date:=current_date+30;
  group_details jsonb := '{"adults":1,"children":[0,7,12]}';
begin
  if not atithi_private.valid_child_policy(policy,4) then raise exception 'valid policy rejected'; end if;
  if atithi_private.valid_child_policy(policy||'{"max_total":5}',4) then raise exception 'oversize policy accepted'; end if;
  room:=jsonb_build_object('policy',policy,'capacity',4,'nights',2,'total','1000.00');
  if atithi_private.group_price(room,group_details) is distinct from 1700::numeric then raise exception 'wrong group price'; end if;
  if atithi_private.group_price(jsonb_set(room,'{policy,infants_allowed}','false'),group_details) is not null then raise exception 'infant restriction ignored'; end if;
  if atithi_private.group_price(jsonb_set(room,'{policy,max_children}','1'),group_details) is not null then raise exception 'child limit ignored'; end if;
  if atithi_private.group_price(jsonb_set(room,'{policy,max_adults}','1'),group_details) is not null then raise exception 'adult limit ignored'; end if;
  insert into auth.users(id,email,email_confirmed_at) values(guest,guest::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=guest;
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'child-policy-fixture','Child policy fixture','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.inventory_settings(property_id,hold_minutes) values(hotel,30);
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Family',true,25);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Family',4,500);
  select id into room_type from atithi_private.room_types where property_id=hotel and capacity=4;
  update atithi_private.room_types set child_policy=policy where id=room_type;
  stay:=jsonb_build_object('slug','child-policy-fixture','check_in',day,'check_out',day+2,'guests',4,
    'name','Fixture','phone','9999999999','requests','','choices',jsonb_build_array(
      jsonb_build_object('type',room_type,'adults',1,'children',jsonb_build_array(0,7,12),'plan','{}'::jsonb,'servings','{}'::jsonb)));
  quote:=public.atithi_checkout(guest,stay,null,null)->'quote';
  if (quote->>'total')::numeric is distinct from 1700::numeric or
    (quote->>'advance')::numeric is distinct from 425::numeric then raise exception 'Quote differs from group pricing %',quote; end if;
end $$;
rollback;
