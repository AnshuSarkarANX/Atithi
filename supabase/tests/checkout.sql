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
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_function_privilege(role_name,'public.atithi_checkout(uuid,jsonb,uuid,text)','execute')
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
  begin
    perform public.atithi_checkout(other_guest,stay,null,null);
    raise exception 'Unverified account';
  exception when sqlstate 'PT403' then null; end;
  reviewed := public.atithi_checkout(guest,stay,null,null);
  if reviewed->'quote'->>'total'<>'6100.02' or reviewed->'quote'->>'advance'<>'1525.01'
    or exists(select from atithi_private.room_allocations where property_id=hotel) then
    raise exception 'Quote mismatch %',reviewed; end if;
  update public.meal_options set price_per_serving_inr=110 where id=dish;
  begin
    perform public.atithi_checkout(guest,stay,key,reviewed->>'version');
    raise exception 'Stale menu accepted';
  exception when sqlstate 'PT409' then null; end;
  reviewed := public.atithi_checkout(guest,stay,null,null);
  held := public.atithi_checkout(guest,stay,key,reviewed->>'version');
  update atithi_private.properties set status='paused' where id=hotel;
  update public.meal_options set active=false where id=dish;
  if held<>public.atithi_checkout(guest,stay,key,reviewed->>'version') then raise exception 'Replay changed'; end if;
  begin
    perform public.atithi_checkout(guest,stay||'{"name":"Changed"}',key,reviewed->>'version');
    raise exception 'Different replay';
  exception when sqlstate 'PT409' then null; end;
  update auth.users set email_confirmed_at=now() where id=other_guest;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=other_guest;
  if public.atithi_guest_stays(other_guest,(held->>'id')::uuid)<>'[]' then raise exception 'Guest leak'; end if;
  result := public.atithi_guest_stays(guest,null)->0;
  if result->'stay'<>reviewed->'quote' or result->>'status'<>'held' or result::text like '%"unit"%'
    or (select count(*) from atithi_private.room_allocations where property_id=hotel)<>2 then raise exception 'Snapshot error'; end if;
  update atithi_private.reservations set expires_at=now()-interval '1 minute' where property_id=hotel;
  update atithi_private.room_allocations set expires_at=now()-interval '1 minute' where property_id=hotel;
  update atithi_private.properties set status='published' where id=hotel;
  if public.atithi_guest_stays(guest,null)->0->>'status'<>'expired'
    or jsonb_array_length(atithi_private.stay_candidates(hotel,day,day+2))<>2 then raise exception 'Stale hold'; end if;
  perform atithi_private.expire_holds();
  if exists(select from atithi_private.room_allocations where property_id=hotel) then raise exception 'Cleanup error'; end if;
end;
$$;
rollback;
