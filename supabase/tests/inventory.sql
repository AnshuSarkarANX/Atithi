begin;
set local lock_timeout = '5s';

do $inventory$
declare
  subject uuid := gen_random_uuid();
  email_address text := subject::text || '@example.invalid';
  room uuid;
  category uuid;
  category_change jsonb := jsonb_build_object('kind','category','name',subject::text,
    'advance_booking_enabled',true,'advance_percent',37.5);
  meal uuid;
  change_room jsonb := jsonb_build_object('kind','room','code',subject::text,'name','Test room',
    'active',true,'capacity',3,'nightly_rate_inr',123.45);
  change_meal jsonb := jsonb_build_object('kind','meal','code',subject::text,'name','Test meal',
    'active',true,'price_per_serving_inr',1.23,'category','Breakfast');
  today date := (now() at time zone 'Asia/Kolkata')::date;
  start_day date := today + 30;
  result jsonb;
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated'] loop
    if has_function_privilege(client_role,'public.atithi_owner_inventory(uuid,jsonb)','EXECUTE')
      or has_function_privilege(client_role,'public.atithi_availability(date,date,integer)','EXECUTE') then
      raise exception 'Browser role can call an inventory RPC';
    end if;
  end loop;
  insert into auth.users (id,email,email_confirmed_at) values (subject,email_address,now());
  begin
    perform public.atithi_owner_inventory(subject,change_room);
    raise exception 'Guest edit accepted';
  exception when insufficient_privilege then null; end;
  insert into auth.identities(user_id,provider_id,provider,identity_data) values
    (subject,subject::text,'google',jsonb_build_object('sub',subject,'email',email_address,'email_verified',true));
  insert into atithi_private.role_allowlist values (email_address,'owner');
  result := public.atithi_owner_inventory(subject,category_change);
  select id into strict category from atithi_private.room_categories where name=subject::text;
  if not (result->'categories' @> jsonb_build_array(jsonb_build_object('id',category,'advance_percent',37.5))) then
    raise exception 'Owner catalogue omitted category policy';
  end if;
  change_room := change_room || jsonb_build_object('category_id',category);
  perform public.atithi_owner_inventory(subject,change_room);
  result := public.atithi_owner_inventory(subject,change_meal);
  select id into strict room from public.rooms where code = subject::text;
  select id into strict meal from public.meal_options where code = subject::text;
  if not (result->'rooms' @> jsonb_build_array(jsonb_build_object('id',room))
      and result->'meals' @> jsonb_build_array(jsonb_build_object('id',meal))) then
    raise exception 'Owner catalogue omitted a new item';
  end if;
  change_room := (change_room - 'code') || jsonb_build_object('id',room);
  change_meal := (change_meal - 'code') || jsonb_build_object('id',meal);
  perform public.atithi_owner_inventory(subject,change_room || '{"capacity":2,"nightly_rate_inr":6.78}');
  perform public.atithi_owner_inventory(subject,change_meal || '{"price_per_serving_inr":0.98,"category":"Dinner"}');
  result := public.atithi_availability(today,today+1,2);
  if not (result->'meals' @> jsonb_build_array(jsonb_build_object('id',meal,'category','Dinner'))) then
    raise exception 'Guest menu did not reflect category edit';
  end if;
  if (result->>'nights')::integer is distinct from 1 or not (result->'rooms' @>
    jsonb_build_array(jsonb_build_object('id',room,'room_total_inr',6.78))) then
    raise exception 'Incorrect one-night room total';
  end if;
  if not (public.atithi_availability(today,today+3,2) @> jsonb_build_object('nights',3,'rooms',
    jsonb_build_array(jsonb_build_object('id',room,'nightly_rate_inr',6.78,'room_total_inr',20.34)))) then
    raise exception 'Incorrect full-stay price for one room';
  end if;
  if not (result->'rooms' @> jsonb_build_array(jsonb_build_object('id',room,'category_name',subject::text,
    'advance_booking_enabled',true,'advance_percent',37.5))) then raise exception 'Missing room category policy'; end if;
  perform public.atithi_owner_inventory(subject,category_change || jsonb_build_object('id',category,'advance_booking_enabled',false));
  if not (public.atithi_availability(today,today+1,2)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room,
    'advance_booking_enabled',false,'advance_percent',null))) then raise exception 'Closed category still showed an advance'; end if;
  if not (result->'rooms' @> jsonb_build_array(jsonb_build_object('id',room,'capacity',2,'nightly_rate_inr',6.78))
      and result->'meals' @> jsonb_build_array(jsonb_build_object('id',meal,'price_per_serving_inr',0.98))) then
    raise exception 'Available inventory did not reflect owner edits';
  end if;
  if public.atithi_availability(start_day,start_day+1,3)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room)) then
    raise exception 'Undersized room returned';
  end if;
  perform public.atithi_owner_inventory(subject,change_room || '{"active":false}');
  perform public.atithi_owner_inventory(subject,change_meal || '{"active":false}');
  result := public.atithi_availability(start_day,start_day+1,1);
  if result->'rooms' @> jsonb_build_array(jsonb_build_object('id',room))
      or result->'meals' @> jsonb_build_array(jsonb_build_object('id',meal)) then
    raise exception 'Inactive item returned';
  end if;
  perform public.atithi_owner_inventory(subject,change_room);
  insert into public.bookings
    (room_id,is_fixture,guest_name,guest_email,guest_count,nightly_rate_inr,check_in,check_out,status)
  values (room,true,'Test guest',email_address,1,123.45,start_day,start_day+2,'confirmed'),
         (room,true,'Test guest',email_address,1,123.45,start_day+3,start_day+5,'awaiting_approval'),
         (room,true,'Test guest',email_address,1,123.45,start_day+2,start_day+3,'cancelled');
  if public.atithi_availability(start_day-1,start_day+1,1)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room))
      or public.atithi_availability(start_day+4,start_day+5,1)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room)) then
    raise exception 'Occupied room returned';
  end if;
  if not (public.atithi_availability(start_day+2,start_day+3,1)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room))) then
    raise exception 'Adjacent stays or cancelled booking blocked the gap';
  end if;
  update atithi_private.inventory_settings set max_stay_nights=2 where singleton;
  if (public.atithi_availability(today,today+29,1)->>'nights')::integer <> 29 then
    raise exception 'Historical stay limit affected availability';
  end if;
  begin
    perform public.atithi_owner_inventory(subject,'{"kind":"settings","max_stay_nights":2}');
    raise exception 'Removed stay setting accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.atithi_availability(today-1,today,1);
    raise exception 'Past arrival accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.atithi_availability(today,today,1);
    raise exception 'Zero nights accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.atithi_availability(today,today+1,0);
    raise exception 'Zero guests accepted';
  exception when invalid_parameter_value then null; end;
  update atithi_private.role_allowlist set role = 'staff' where email = email_address;
  begin
    perform public.atithi_owner_inventory(subject);
    raise exception 'Staff can read owner catalogue';
  exception when insufficient_privilege then null; end;
  begin
    perform public.atithi_owner_inventory(subject,change_meal);
    raise exception 'Revoked owner can edit inventory';
  exception when insufficient_privilege then null; end;
end;
$inventory$;
rollback;
