begin;
do $$
declare
  owner_id uuid:=gen_random_uuid();
  staff_id uuid:=gen_random_uuid();
  guest_id uuid:=gen_random_uuid();
  small_hotel uuid:=gen_random_uuid();
  big_hotel uuid:=gen_random_uuid();
  draft_hotel uuid:=gen_random_uuid();
  foreign_hotel uuid:=gen_random_uuid();
  category_a uuid:=gen_random_uuid();
  category_b uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid();
  d uuid:=gen_random_uuid();
  past_booking uuid:=gen_random_uuid();
  future_booking uuid:=gen_random_uuid();
  today date:=(statement_timestamp() at time zone 'Asia/Kolkata')::date;
  previous_day date:=date_trunc('month',today)::date-1;
  result jsonb;
  day_summary jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[owner_id,staff_id,guest_id]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (owner_id,staff_id,guest_id);
  insert into atithi_private.properties(id,slug,name,locality,state,status,occupancy_tracking_since)
    values(small_hotel,small_hotel::text,'A Small','Hill','Assam','published',previous_day),
      (big_hotel,big_hotel::text,'B Large','Hill','Assam','paused',previous_day),
      (draft_hotel,draft_hotel::text,'C Draft',null,null,'draft',null),
      (foreign_hotel,foreign_hotel::text,'Other Hotel','Hill','Assam','published',previous_day);
  insert into atithi_private.property_memberships(property_id,user_id,role)
    values(small_hotel,owner_id,'owner'),(big_hotel,owner_id,'owner'),(draft_hotel,owner_id,'owner'),
      (foreign_hotel,guest_id,'owner'),(big_hotel,staff_id,'manager');
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent)
    values(category_a,small_hotel,'A',true,0),(category_b,big_hotel,'B',true,0);
  insert into public.rooms(id,property_id,category_id,code,name,capacity,nightly_rate_inr)
    values(a,small_hotel,category_a,'A1','A1',2,1000),
      (b,big_hotel,category_b,'B1','B1',2,1000),(c,big_hotel,category_b,'B2','B2',2,1000),(d,big_hotel,category_b,'B3','B3',2,1000);
  insert into atithi_private.reservations(id,property_id,guest_id,request_id,payload,snapshot,version,expires_at,status,source)
    values(past_booking,small_hotel,null,gen_random_uuid(),
      jsonb_build_object('check_in',previous_day,'check_out',previous_day+1,'name','Fixture'),'{}','test',now(),'completed','phone'),
      (future_booking,big_hotel,null,gen_random_uuid(),
      jsonb_build_object('check_in',today+2,'check_out',today+3,'name','Fixture'),
      '{"lines":[{"choice":{"adults":2,"children":[]}},{"choice":{"adults":1,"children":[]}}]}','test',now(),'confirmed','phone');
  insert into atithi_private.guest_stays(property_id,reservation_id,line_number,room_id,adults,children,arrived_at,departed_at)
    values(small_hotel,past_booking,1,a,2,0,
      (previous_day+time '14:00') at time zone 'Asia/Kolkata',
      (previous_day+1+time '10:00') at time zone 'Asia/Kolkata');
  insert into atithi_private.room_allocations(property_id,reservation_id,line_number,room_id,nights)
    values(big_hotel,future_booking,1,b,daterange(today+2,today+3,'[)')),
      (big_hotel,future_booking,2,c,daterange(today+2,today+3,'[)'));
  result:=public.atithi_owner_portfolio(owner_id);
  if jsonb_array_length(result->'hotels')<>3 or jsonb_array_length(result#>'{portfolio,daily}') not between 365 and 366 or
    result#>>'{portfolio,upcoming}'<>'1' or result#>>'{portfolio,operational}'<>'4' or
    result->'hotels' @> jsonb_build_array(jsonb_build_object('id',foreign_hotel))
    then raise exception 'Portfolio scope or totals incorrect %',result; end if;
  select item into day_summary from jsonb_array_elements(result#>'{portfolio,daily}') item
    where item->>'day'=previous_day::text;
  if day_summary->>'used'<>'1' or day_summary->>'capacity'<>'4' or day_summary->>'observed'<>'true'
    then raise exception 'Weighted historical occupancy incorrect %',day_summary; end if;
  if result#>>'{portfolio,daily,0,observed}'<>'false' or result#>>'{portfolio,daily,0,capacity}'<>'0'
    then raise exception 'Missing history fabricated'; end if;
  result:=public.atithi_team(staff_id,'read',jsonb_build_object('property_id',big_hotel,'period','today'));
  if jsonb_array_length(result#>'{hotels,0,daily}') not between 365 and 366 or result#>>'{hotels,0,activity,upcoming}'<>'1' or result#>>'{hotels,0,activity,guest_capacity}'<>'6' then
    raise exception 'Assigned hotel trend unavailable';
  end if;
  begin perform public.atithi_owner_portfolio(staff_id);
    raise exception 'Staff portfolio leak';
  exception when sqlstate 'PT403' then null; end;
  if has_function_privilege('authenticated','public.atithi_owner_portfolio(uuid)','execute') then
    raise exception 'Browser portfolio RPC grant';
  end if;
end $$;
rollback;
