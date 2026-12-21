begin;
do $$
declare
  manager uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  receptionist uuid := gen_random_uuid();
  hotel uuid := atithi_private.legacy_property();
  category uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  typ uuid;
  start_day date := (now() at time zone 'Asia/Kolkata')::date+55;
  stay jsonb := jsonb_build_object('arrival',start_day,'departure',start_day+2);
  first_night jsonb := stay||jsonb_build_object('departure',start_day+1);
  last_night jsonb := stay||jsonb_build_object('arrival',start_day+1);
  pick jsonb := jsonb_build_object('room_id',a,'check_in',start_day,'check_out',start_day+2,
    'guests',2,'guest_name','Synthetic guest','meals','{}'::jsonb);
  quote jsonb;
  result jsonb;
  rule_id uuid;
begin
  if has_function_privilege('authenticated','public.atithi_property_rates(uuid,uuid,text,jsonb)','execute') then
    raise exception 'Browser RPC access'; end if;
  insert into auth.users(id,email,email_confirmed_at) select id,id::text||'@example.invalid',now() from unnest(array[manager,guest,receptionist]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (manager,guest,receptionist);
  insert into atithi_private.property_memberships values(hotel,manager,'manager'),(hotel,receptionist,'receptionist');
  insert into atithi_private.room_categories(id,name,advance_booking_enabled,advance_percent) values(category,category::text,true,25);
  insert into public.rooms(id,code,name,capacity,nightly_rate_inr,category_id)
    values(a,a::text,'Triple',3,1000,category),(b,b::text,'Triple',3,1000,category);
  select room_type_id into typ from public.rooms where id=a;
  update atithi_private.inventory_settings set hold_minutes=30 where property_id=hotel;
  begin
    perform public.atithi_property_rates(receptionist,hotel,'read','{}');
    raise exception 'Receptionist allowed';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_property_rates(manager,hotel,'maintenance',first_night||jsonb_build_object('target',gen_random_uuid()));
    raise exception 'Other unit allowed';
  exception when sqlstate 'PT400' then null; end;
  quote := public.atithi_reserve(guest,pick);
  result := public.atithi_property_rates(manager,hotel,'rate',last_night||jsonb_build_object('target',typ,'amount','1200.05'));
  rule_id := (result->'rules'->0->>'id')::uuid;
  begin
    perform public.atithi_reserve(guest,pick,gen_random_uuid(),quote->>'version');
    raise exception 'Old rate used';
  exception when sqlstate 'PT409' then null; end;
  quote := public.atithi_reserve(guest,pick);
  if not (quote->'quote' @> '{"room_total_inr":2200.05,"advance_inr":550.01}') or
    not (public.atithi_availability(start_day,start_day+2,2)->'rooms' @> jsonb_build_array(jsonb_build_object('id',a,'room_total_inr',2200.05))) then
    raise exception 'V1 rate mismatch'; end if;
  result := public.atithi_property_rates(manager,hotel,'preview',stay);
  if not (result->'candidates' @> jsonb_build_array(jsonb_build_object('unit',a,'total','2200.05'))) then
    raise exception 'Wrong V2 price %',result; end if;
  begin
    perform public.atithi_property_rates(manager,hotel,'rate',stay||jsonb_build_object('target',typ,'amount','2000'));
    raise exception 'Overlapping price accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_property_rates(manager,hotel,'remove',jsonb_build_object('target',rule_id));
  perform public.atithi_property_rates(manager,hotel,'maintenance',first_night||jsonb_build_object('target',a));
  perform public.atithi_property_rates(manager,hotel,'maintenance',last_night||jsonb_build_object('target',b));
  result := public.atithi_property_rates(manager,hotel,'preview',stay);
  if result->'candidates' @> jsonb_build_array(jsonb_build_object('type',typ)) then raise exception 'Mid-stay move'; end if;
  if atithi_private.room_occupied(a,start_day+1,start_day+2) then raise exception 'Back-to-back blocked'; end if;
  begin
    perform public.atithi_reserve(guest,pick);
    raise exception 'Maintenance bypassed';
  exception when sqlstate 'PT409' then null; end;
  pick := pick||jsonb_build_object('check_in',start_day+1);
  quote := public.atithi_reserve(guest,pick);
  perform public.atithi_reserve(guest,pick,gen_random_uuid(),quote->>'version');
  begin
    perform public.atithi_property_rates(manager,hotel,'maintenance',last_night||jsonb_build_object('target',a));
    raise exception 'Hold bypassed';
  exception when sqlstate 'PT409' then null; end;
  update public.bookings set hold_expires_at=now()-interval '1 minute' where room_id=a;
  if atithi_private.room_occupied(a,start_day+1,start_day+2) then raise exception 'Expired hold still blocks'; end if;
  perform public.atithi_property_rates(manager,hotel,'closure',last_night||jsonb_build_object('target',typ));
  if not atithi_private.room_occupied(a,start_day+1,start_day+2) then raise exception 'Closure bypassed'; end if;
  update atithi_private.properties set status='paused' where id=hotel;
  if public.atithi_property_rates(manager,hotel,'preview',stay)->'candidates'<>'[]' then raise exception 'Paused offer'; end if;
end;
$$;
rollback;
