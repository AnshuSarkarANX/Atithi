begin;
do $$
declare
  hotel uuid:=gen_random_uuid();
  staff uuid:=gen_random_uuid();
  boss uuid:=gen_random_uuid();
  category uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  details jsonb;
  stay jsonb;
  result jsonb;
  request jsonb:=jsonb_build_object('property_id',hotel,'period','week');
  report jsonb;
  c uuid:=gen_random_uuid();
begin
  if has_function_privilege('authenticated','atithi_private.hotel_metrics(uuid,date,date,date)','execute')
    or has_function_privilege('anon','public.atithi_team(uuid,text,jsonb)','execute') then raise exception 'Direct access'; end if;
  insert into auth.users(id,email,email_confirmed_at) values(staff,staff::text||'@example.invalid',now()),(boss,boss::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (staff,boss);
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'desk-lodge','Desk Lodge','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,staff,'receptionist'),(hotel,boss,'manager');
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent) values(category,hotel,'Double',true,0);
  insert into public.rooms(property_id,id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,a,category,'101','Double',2,1500),(hotel,b,category,'102','Double',2,1500);
  details:=jsonb_build_object('request',gen_random_uuid(),'name','Test Guest','phone','9999999999','source','phone',
    'arrival',today,'departure',today+1,'rooms',jsonb_build_array(
    jsonb_build_object('unit',a,'price','1500.25','adults',2,'children',0),
    jsonb_build_object('unit',b,'price','1500.00','adults',1,'children',1)));
  stay:=public.atithi_front_desk(staff,hotel,'create',details);

  insert into public.rooms(property_id,id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,c,category,'103','Double',2,1500);
  perform public.atithi_property_rates(boss,hotel,'maintenance',jsonb_build_object('target',c,'arrival',today,'departure',today+2));
  perform public.atithi_front_desk(staff,hotel,'create',details||jsonb_build_object('request',gen_random_uuid(),
    'arrival',today+1,'departure',today+4));
  perform public.atithi_front_desk(staff,hotel,'arrive',stay||jsonb_build_object(
    'request',gen_random_uuid(),'line',1,'adults',1,'children',0));
  result:=public.atithi_team(staff,'read',request)#>'{hotels,0,activity}';
  report:=result->'report';
  if not result @> '{"occupied":1,"present":1,"arrivals":1,"tomorrow":1,"operational":2,"vacant":1,"occupancy":50,"reserved":2}'
    or jsonb_array_length(report->'days')<>7 or report->>'due'<>'6000.50'
    or (select sum((d->>'used')::int) from jsonb_array_elements(report->'days') d)<>8
    or (select sum((d->>'capacity')::int) from jsonb_array_elements(report->'days') d)<>19
    or not (report->'parties' @> '[{"kind":"tomorrow","guests":4,"rooms":["101","102"]},{"kind":"arrivals","guests":2,"rooms":["102"]}]')
    then raise exception 'Bad forecast %',result; end if;
  if (public.atithi_team(staff,'read','{}')#>'{hotels,0,activity}') is distinct from (result-'report')
    then raise exception 'Portfolio mismatch'; end if;
  begin
    perform public.atithi_team(staff,'read',request||jsonb_build_object('period','custom','start',today,'end',today+366));
    raise exception 'Oversized window';
  exception when sqlstate 'PT400' then null; end;
  perform public.atithi_front_desk(staff,hotel,'no_show',stay||jsonb_build_object('request',gen_random_uuid(),'line',2,'reason',''));
  result:=public.atithi_team(staff,'read',request||'{"period":"tomorrow"}')#>'{hotels,0,activity}';
  if not result @> '{"arrivals":0,"present":1,"report":{"days":[{"used":2,"capacity":2}]}}'
    then raise exception 'No-show or current presence changed'; end if;
  update atithi_private.guest_stays set arrived_at=now()-interval '2 days' where room_id=a;
  perform public.atithi_front_desk(boss,hotel,'depart',stay||jsonb_build_object('request',gen_random_uuid(),'line',1,'reason','Invoice'));
  result:=public.atithi_team(staff,'read',request||jsonb_build_object('period','custom','start',today-2,'end',today-1))#>'{hotels,0,activity}';
  if result->>'present'<>'0' or result#>>'{report,days,1,used}' is distinct from '1'
    then raise exception 'History mismatch'; end if;
  update public.rooms set active=false where property_id=hotel;
  result:=public.atithi_team(staff,'read',request)#>'{hotels,0,activity}';
  if result->'occupancy' is distinct from 'null'::jsonb or result#>>'{report,days,0,capacity}' is distinct from '0'
    then raise exception 'Zero capacity'; end if;
  begin
    perform public.atithi_team(staff,'read',request||jsonb_build_object('property_id',atithi_private.legacy_property()));
    raise exception 'Cross hotel';
  exception when sqlstate 'PT403' then null; end;
end $$;
rollback;
