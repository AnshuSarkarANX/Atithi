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
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_function_privilege(role_name,'public.atithi_payments(uuid,text,jsonb)','execute') or has_function_privilege(role_name,'public.atithi_checkout(uuid,jsonb,uuid,text)','execute')
      or has_function_privilege(role_name,'public.atithi_guest_stays(uuid,uuid)','execute') then
      raise exception 'Browser RPC access'; end if;
  end loop;
  insert into auth.users(id,email,email_confirmed_at) values(guest,guest::text||'@example.invalid',now()),
    (other_guest,other_guest::text||'@example.invalid',null);
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=guest;
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'checkout-lodge','Checkout Lodge','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.inventory_settings(property_id,hold_minutes) values(hotel,30);
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category,hotel,'Double',true,25);
  insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,category,'101','Double',2,1500),(hotel,category,'102','Double',2,1500);
  select id into room_type from atithi_private.room_types where property_id=hotel;
  insert into public.meal_options(property_id,id,code,name,category,price_per_serving_inr)
    values(hotel,dish,'D','Dinner','Dinner',100.02);
  stay := jsonb_build_object('slug','checkout-lodge','check_in',day,'check_out',day+2,'guests',3,
    'name','Fixture','phone','9999999999','requests','','choices',jsonb_build_array(
    jsonb_build_object('type',room_type,'adults',2,'children','[]'::jsonb,
      'plan',jsonb_build_object('daily',jsonb_build_object(dish,1),(day+1)::text,'{}'::jsonb),
      'servings',jsonb_build_object(dish,1)),
    jsonb_build_object('type',room_type,'adults',1,'children','[]'::jsonb,'plan','{}'::jsonb,'servings','{}'::jsonb)));
  insert into auth.users(id,email,email_confirmed_at) values(manager,manager::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=manager;
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,manager,'manager');
  begin
    perform public.atithi_payments(manager,'ledger',jsonb_build_object('hotel',gen_random_uuid()));
    raise exception 'Cross-hotel access';
  exception when sqlstate 'PT403' then null; end;
  foreach mode in array array['late','timeout','decline','pending','approve','instant','retained','zero','zeroapproval'] loop
    update atithi_private.properties set registration=jsonb_build_object('policies',jsonb_build_object(
      'confirmation',case when mode in ('instant','zero','retained') then 'instant' else 'approval' end,
      'cancellation',case when mode='retained' then 'non-refundable' else 'flexible' end)) where id=hotel;
    if mode like 'zero%' then
      update atithi_private.room_categories set advance_percent=0 where id=category;
    end if;
    reviewed := public.atithi_checkout(guest,stay,null,null);
    key := gen_random_uuid();
    held := public.atithi_checkout(guest,stay,key,reviewed->>'version');
    booking := (held->>'id')::uuid;
    args := jsonb_build_object('id',booking,'hotel',hotel,'reason','Fixture','order','order_'||mode);
    if mode not like 'zero%' then
      perform public.atithi_payments(guest,'order',args);
      perform public.atithi_payments(null,'bind',args);
      notice := args || jsonb_build_object('payment','pay_'||mode,'currency','INR','paise',152501);
      begin
        perform public.atithi_payments(null,'capture',notice||'{"paise":1}');
        raise exception 'Wrong amount';
      exception when sqlstate 'PT409' then null; end;
      if mode='late' then
        update atithi_private.reservations set expires_at=now()-interval '1 second' where id=booking;
      end if;
      perform public.atithi_payments(null,'capture',notice);
      perform public.atithi_payments(null,'capture',notice);
      if (select count(*) from atithi_private.payment_events where reservation_id=booking and kind='captured')<>1 then
        raise exception 'Duplicate capture'; end if;
    end if;
    result := public.atithi_guest_stays(guest,booking)->0;
    if result->>'status'<>(case when mode='late' then 'expired' when mode in ('instant','retained','zero')
        then 'confirmed' else 'awaiting_approval' end) then raise exception 'Wrong status %',mode; end if;
    if mode='timeout' then
      update atithi_private.reservations set decision_by=now()-interval '1 second' where id=booking;
      perform atithi_private.expire_holds();
      perform atithi_private.expire_holds();
    elsif mode='decline' then
      perform public.atithi_payments(manager,'decline',args);
    elsif mode in ('approve','zeroapproval','zero') then
      if mode<>'zero' then perform public.atithi_payments(manager,'approve',args); end if;
      if exists(select from atithi_private.room_allocations where reservation_id=booking and expires_at is not null)
        then raise exception 'Confirmed allocation still expires'; end if;
      perform public.atithi_payments(manager,'hotel_cancel',args);
    elsif mode<>'late' then
      result := public.atithi_payments(guest,'preview',args);
      if result->>'refund'<>(case when mode='retained' then '0.00' else '1525.01' end) then raise exception 'Refund amount'; end if;
      if mode='instant' then
        -- Simulate crossing the exact stored cutoff after the preview.
        update atithi_private.reservations set snapshot=jsonb_set(snapshot,'{deadline}',to_jsonb(clock_timestamp())) where id=booking;
        begin
          perform public.atithi_payments(guest,'cancel',args||jsonb_build_object('preview',result));
          raise exception 'Stale cancellation preview';
        exception when sqlstate 'PT409' then null; end;
        if public.atithi_payments(guest,'preview',args)->>'refund'<>'0.00' then raise exception 'Cutoff ignored'; end if;
        perform public.atithi_payments(manager,'hotel_cancel',args);
      else
        perform public.atithi_payments(guest,'cancel',args||jsonb_build_object('preview',result));
      end if;
    end if;
    if exists(select from atithi_private.room_allocations where reservation_id=booking) then raise exception 'Room held %',mode; end if;
    result := public.atithi_payments(null,'refund',args);
    if mode in ('zero','zeroapproval','retained') then
      if result is not null then raise exception 'Unexpected refund'; end if;
    else
      if result is null or public.atithi_payments(null,'refund',args) is not null then raise exception 'Refund claim %',mode; end if;
      perform public.atithi_payments(null,'settle',args||jsonb_build_object('state','processed','refund','rfnd_'||mode));
      if public.atithi_payments(null,'refund',args) is not null then raise exception 'Duplicate refund'; end if;
    end if;
  end loop;
  if jsonb_array_length(public.atithi_payments(manager,'ledger',args))<>9 then raise exception 'Wrong ledger'; end if;
  if to_regprocedure('public.atithi_operations(uuid,text,jsonb)') is not null then
    result:=public.atithi_operations(manager,'export',jsonb_build_object('hotel',hotel,'start',day,'end',day+1));
    if jsonb_array_length(result->'rows')<>9 or not result @>
      '{"totals":{"advance":"10675.07","refunded":"9150.06","net":"1525.01","due":"0.00"}}'
      then raise exception 'Provider ledger reconciliation %',result->'totals'; end if;
  end if;
end;
$$;
rollback;
