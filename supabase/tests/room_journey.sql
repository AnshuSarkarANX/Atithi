begin;
do $$
declare
  hotel uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  other_guest uuid := gen_random_uuid();
  dish uuid := gen_random_uuid();
  key uuid := gen_random_uuid();
  day date := current_date+30;
  stay jsonb;
  reviewed jsonb;
  held jsonb;
  result jsonb;
  room_type uuid;
  role_name text;
  booking uuid;
  args jsonb;
  notice jsonb;
  manager uuid := gen_random_uuid();
  mode text;
  triple uuid;
  initial_day date:=day;
  order_key text;
  summary jsonb;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_function_privilege(role_name,'public.atithi_payments(uuid,text,jsonb)','execute') or has_function_privilege(role_name,'public.atithi_checkout(uuid,jsonb,uuid,text)','execute')
      or has_function_privilege(role_name,'public.atithi_guest_stays(uuid,uuid)','execute') then
      raise exception 'Browser RPC access'; end if;
  end loop;
  insert into auth.users(id,email,email_confirmed_at) values(guest,guest::text||'@example.invalid',now()),
    (other_guest,other_guest::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (guest,other_guest);
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'journey-lodge','Journey Lodge','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.inventory_settings(property_id,hold_minutes) values(hotel,30);
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Double',true,25);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Triple',3,2000),(hotel,category,'102','Double',2,1500);
  select id into room_type from atithi_private.room_types where property_id=hotel and capacity=2;
  select id into triple from atithi_private.room_types where property_id=hotel and capacity=3;
  insert into public.meal_options(property_id,id,code,name,category,price_per_serving_inr)
    values(hotel,dish,'D','Dinner','Dinner',100.02);
  insert into auth.users(id,email,email_confirmed_at) values(manager,manager::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=manager;
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,manager,'manager');
  begin
    perform public.atithi_payments(manager,'ledger',jsonb_build_object('hotel',gen_random_uuid()));
    raise exception 'Cross-hotel access';
  exception when sqlstate 'PT403' then null; end;

  foreach mode in array array['instant','approval','zero','zeroapproval'] loop
    update atithi_private.properties set registration=jsonb_build_object('policies',jsonb_build_object(
      'confirmation',case when mode in ('instant','zero') then 'instant' else 'approval' end,
      'cancellation','flexible')) where id=hotel;
    update atithi_private.room_categories set advance_percent=case when mode like 'zero%' then 0 else 25 end where id=category;
    result:=public.atithi_hotel_selection('journey-lodge',day,day+2);
    if jsonb_array_length(result->'candidates') is distinct from 2 then raise exception 'Expected two available rooms'; end if;
    stay := jsonb_build_object('slug','journey-lodge','check_in',day,'check_out',day+2,'guests',5,
      'name','Fixture','phone','9999999999','requests','','choices',jsonb_build_array(
      jsonb_build_object('type',triple,'adults',3,'children','[]'::jsonb,
        'plan',jsonb_build_object('daily',jsonb_build_object(dish,1),(day+1)::text,'{}'::jsonb),
        'servings',jsonb_build_object(dish,1)),
      jsonb_build_object('type',room_type,'adults',2,'children','[]'::jsonb,'plan','{}'::jsonb,'servings','{}'::jsonb)));
    reviewed:=public.atithi_checkout(guest,stay,null,null);
    if reviewed->'quote'->>'total' is distinct from '7100.02' or
      reviewed->'quote'->>'advance' is distinct from (case when mode like 'zero%' then '0.00' else '1775.01' end)
      then raise exception 'Quote mismatch %',mode; end if;
    key:=gen_random_uuid();
    held:=public.atithi_checkout(guest,stay,key,reviewed->>'version');
    booking:=(held->>'id')::uuid;
    if held<>public.atithi_checkout(guest,stay,key,reviewed->>'version') or
      jsonb_array_length(atithi_private.stay_candidates(hotel,day,day+2))<>0 then raise exception 'Hold failed'; end if;
    order_key:='order_'||replace(booking::text,'-','');
    args:=jsonb_build_object('id',booking,'hotel',hotel,'order',order_key);
    if mode not like 'zero%' then
      if to_regprocedure('public.atithi_calendar(uuid,uuid,text,jsonb)') is not null then
        result:=public.atithi_calendar(manager,hotel,'calendar',jsonb_build_object('arrival',day,'departure',day+2));
        if result#>>'{rooms,0,events,0,state}' is distinct from 'Held' then raise exception 'Missing hold'; end if;
      end if;
      result:=public.atithi_payments(guest,'order',args);
      if to_regprocedure('atithi_private.hotel_metrics(uuid,date,date,date)') is not null then
        summary:=public.atithi_team(manager,'read',jsonb_build_object('property_id',hotel,'period','custom',
          'start',day,'end',day+1))#>'{hotels,0,activity,report}';
        if not summary @> '{"parties":[{"kind":"held","guests":5}],"days":[{"used":0}]}'
          then raise exception 'Held rooms included in forecast'; end if;
      end if;
      if result->>'amount' is distinct from '1775.01' then raise exception 'Order amount'; end if;
      perform public.atithi_payments(null,'bind',args);
      if not exists(select from jsonb_array_elements(public.atithi_payments(null,'work','{}')) j where j->>'order_id'=order_key)
        then raise exception 'Missing reconciliation job'; end if;
      perform public.atithi_payments(null,'check',args);
      notice:=args||jsonb_build_object('currency','INR','payment','pay_'||replace(booking::text,'-',''),'paise',177501);
      begin
        perform public.atithi_payments(null,'capture',notice||'{"paise":1}');
        raise exception 'Wrong amount accepted';
      exception when sqlstate 'PT409' then null; end;
      perform public.atithi_payments(null,'capture',notice);
      perform public.atithi_payments(null,'capture',notice);
      if (select count(*) from atithi_private.payment_events where reservation_id=booking and kind='captured')<>1
        then raise exception 'Duplicate capture'; end if;
    end if;
    if mode in ('approval','zeroapproval') then
      if to_regprocedure('atithi_private.hotel_metrics(uuid,date,date,date)') is not null then
        summary:=public.atithi_team(manager,'read',jsonb_build_object('property_id',hotel,'period','custom',
          'start',day,'end',day+1))#>'{hotels,0,activity}';
        if not summary @> '{"pending":1,"report":{"parties":[{"kind":"pending","guests":5}],"days":[{"used":0}]}}'
          then raise exception 'Pending approval forecast'; end if;
      end if;
      if to_regprocedure('public.atithi_calendar(uuid,uuid,text,jsonb)') is not null then
        result:=public.atithi_calendar(manager,hotel,'calendar',jsonb_build_object('arrival',day,'departure',day+2));
        if result#>>'{rooms,1,events,0,state}' is distinct from 'Pending' then raise exception 'Missing decision'; end if;
      end if;
      result:=public.atithi_guest_stays(guest,booking)->0;
      if result->>'status' is distinct from 'awaiting_approval' or (result->>'decision_by')::timestamptz<now()+interval '119 minutes' then
        raise exception 'Approval deadline'; end if;
      perform public.atithi_payments(manager,'approve',args);
    end if;
    result:=public.atithi_guest_stays(guest,booking)->0;
    if result->>'status' is distinct from 'confirmed' or result->>'guests' is distinct from '5'
      or public.atithi_guest_stays(other_guest,booking)<>'[]' then raise exception 'Guest view %',mode; end if;
    if mode like 'zero%' and (result->>'paid_at' is not null or result->>'ordered'<>'false') then raise exception 'Unexpected order'; end if;
    day:=day+2;
  end loop;
  summary:=public.atithi_payments(manager,'ledger',jsonb_build_object('hotel',hotel));
  if jsonb_array_length(summary)<>4 or jsonb_array_length(public.atithi_guest_stays(guest,null))<>4
    or jsonb_array_length(atithi_private.stay_candidates(hotel,initial_day,day))<>0
    or jsonb_array_length(atithi_private.stay_candidates(hotel,day,day+1))<>2 then raise exception 'Ledger or inventory mismatch'; end if;
  -- Linked development still runs Phase 11. Exercise the desk handoff on Phase 12.
  if to_regprocedure('public.atithi_front_desk(uuid,uuid,text,jsonb)') is not null then
    day:=(now() at time zone 'Asia/Kolkata')::date;
    stay:=stay||jsonb_build_object('check_in',day,'check_out',day+2);
    stay:=jsonb_set(stay,'{choices,0,plan}',jsonb_build_object('daily',jsonb_build_object(dish,1),(day+1)::text,'{}'::jsonb));
    reviewed:=public.atithi_checkout(guest,stay,null,null);
    held:=public.atithi_checkout(guest,stay,gen_random_uuid(),reviewed->>'version');
    booking:=(held->>'id')::uuid;
    perform public.atithi_payments(manager,'approve',jsonb_build_object('hotel',hotel,'id',booking));
    for n in 1..2 loop
      perform public.atithi_front_desk(manager,hotel,'arrive',jsonb_build_object('request',gen_random_uuid(),'id',booking,
        'line',n,'adults',4-n,'children',0));
      result:=public.atithi_front_desk(manager,hotel,'read','{}');
      if (result->>'occupied')::int<>n or (result->>'present')::int<>1+2*n then raise exception 'Online arrival'; end if;
    end loop;
    perform public.atithi_front_desk(manager,hotel,'receipt',jsonb_build_object('request',gen_random_uuid(),'id',booking,
      'method','cash','amount','7100.02'));
    for n in 1..2 loop
      perform public.atithi_front_desk(manager,hotel,'depart',jsonb_build_object('request',gen_random_uuid(),'id',booking,
        'line',n,'reason',''));
    end loop;
    result:=public.atithi_guest_stays(guest,booking)->0;
    if result->>'status' is distinct from 'completed' or result->>'outstanding' is distinct from '0.00' then
      raise exception 'Final balance or guest status'; end if;
  end if;
end;
$$;
rollback;
