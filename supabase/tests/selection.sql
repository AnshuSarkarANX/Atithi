begin;
do $$
declare
  hotel uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  day date := (now() at time zone 'Asia/Kolkata')::date+20;
  result jsonb;
begin
  if has_function_privilege('anon','public.atithi_hotel_selection(text,date,date)','execute') or
    has_function_privilege('authenticated','public.atithi_hotel_selection(text,date,date)','execute') then
    raise exception 'Direct RPC access'; end if;
  insert into atithi_private.properties(id,slug,name,locality,state,registration)
    values(hotel,'selection-lodge','Selection Lodge','Tenga','Arunachal Pradesh',
      '{"address":"Hill Road","description":"Test property","phone":"9999999999","facilities":["Parking"]}');
  if public.atithi_hotel_selection('selection-lodge',day,day+2)<>'{"status":"unavailable"}' then raise exception 'Draft exposed'; end if;
  update atithi_private.properties set status='published' where id=hotel;
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Double',true,20);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Double',2,1500),(hotel,category,'102','Double',2,1500);
  update atithi_private.room_types set beds='One queen',photos=array['sample.jpg'] where property_id=hotel;
  insert into public.meal_options(property_id,code,name,category,price_per_serving_inr,active)
    values(hotel,'A','Rice','Dinner',125.50,true),(hotel,'B','Soup','Lunch',75,false);
  result := public.atithi_hotel_selection('selection-lodge',day,day+2);
  if jsonb_array_length(result->'candidates')<>2 or jsonb_array_length(result->'meals')<>1
    or result->'meals'->0->>'price'<>'125.50' or result->>'checkin'<>'14:00'
    or result->>'phone'<>'9999999999' or result::text not like '%One queen%' then raise exception 'Wrong property'; end if;
  update atithi_private.properties set status='paused' where id=hotel;
  if public.atithi_hotel_selection('selection-lodge',day,day+2)<>'{"status":"paused"}' then raise exception 'Paused details leaked'; end if;
end;
$$;
rollback;
