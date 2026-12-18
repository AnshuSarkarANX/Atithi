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
  task jsonb;
  span jsonb:=jsonb_build_object('arrival',today,'departure',today+7);
  c uuid:=gen_random_uuid();
  result jsonb;
begin
  if has_function_privilege('authenticated','public.atithi_calendar(uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.atithi_calendar(uuid,uuid,text,jsonb)','execute') then raise exception 'Direct access'; end if;
  insert into auth.users(id,email,email_confirmed_at) values(staff,staff::text||'@example.invalid',now()),(boss,boss::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (staff,boss);
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(hotel,'desk-lodge','Desk Lodge','Tenga','Arunachal Pradesh','published');
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,staff,'receptionist'),(hotel,boss,'manager');
  insert into atithi_private.room_categories(id,property_id,name,advance_booking_enabled,advance_percent) values(category,hotel,'Double',true,0);
  insert into public.rooms(property_id,id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,a,category,'101','Double',2,1500),(hotel,b,category,'102','Double',2,1500);

  insert into public.rooms(property_id,id,category_id,code,name,capacity,nightly_rate_inr)
    values(hotel,c,category,'103','Double',2,1500);
  details:=jsonb_build_object('request',gen_random_uuid(),'name','Test Guest','phone','9999999999','source','phone',
    'arrival',today,'departure',today+2,'rooms',jsonb_build_array(
    jsonb_build_object('unit',a,'price','1500.25','adults',2,'children',0)));
  stay:=public.atithi_front_desk(staff,hotel,'create',details);
  task:=stay||jsonb_build_object('request',gen_random_uuid(),'line',1,'from',a,'target',b);
  begin
    perform public.atithi_calendar(staff,hotel,'calendar',span||jsonb_build_object('departure',today+31));
    raise exception 'Unbounded window';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.atithi_calendar(staff,hotel,'move',task||jsonb_build_object('target',(select id from public.rooms where property_id<>hotel limit 1)));
    raise exception 'Cross hotel destination';
  exception when sqlstate 'PT409' then null; end;
  update public.rooms set active=false where id=b;
  begin
    perform public.atithi_calendar(staff,hotel,'move',task);
    raise exception 'Inactive destination';
  exception when sqlstate 'PT409' then null; end;
  update public.rooms set active=true where id=b;
  begin
    perform public.atithi_calendar(staff,atithi_private.legacy_property(),'calendar',span);
    raise exception 'Cross hotel read';
  exception when sqlstate 'PT403' then null; end;
  perform public.atithi_property_rates(boss,hotel,'maintenance',jsonb_build_object('target',c,'arrival',today+1,'departure',today+3));
  begin
    perform public.atithi_calendar(staff,hotel,'move',task||jsonb_build_object('target',c));
    raise exception 'Moved into overlapping block';
  exception when sqlstate 'PT409' then null; end;
  result:=public.atithi_calendar(staff,hotel,'calendar',span);
  if result#>>'{rooms,0,events,0,state}' is distinct from 'Confirmed' or
     result#>>'{rooms,2,events,0,state}' is distinct from 'Maintenance' then raise exception 'Original lost %',result; end if;
  perform public.atithi_property_rates(boss,hotel,'maintenance',jsonb_build_object('target',b,'arrival',today+2,'departure',today+3));
  perform public.atithi_calendar(staff,hotel,'move',task);
  perform public.atithi_calendar(staff,hotel,'move',task);
  begin
    perform public.atithi_calendar(staff,hotel,'move',task||jsonb_build_object('from',b,'target',a));
    raise exception 'Changed retry';
  exception when sqlstate 'PT409' then null; end;
  result:=public.atithi_calendar(staff,hotel,'calendar',span);
  if result#>'{rooms,0,events}'<>'[]'::jsonb or result#>>'{rooms,1,events,0,id}' is distinct from stay->>'id'
    or (select count(*) from atithi_private.desk_events where reservation_id=(stay->>'id')::uuid and action='move')<>1
    then raise exception 'Move or retry failed'; end if;
  begin
    perform public.atithi_calendar(staff,hotel,'move',task||jsonb_build_object('request',gen_random_uuid()));
    raise exception 'Stale source';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.atithi_calendar(staff,hotel,'arrive',stay||jsonb_build_object('line',1,'expectedRoom','101','request',gen_random_uuid(),'adults',2,'children',0));
    raise exception 'Stale check-in';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_calendar(staff,hotel,'arrive',stay||jsonb_build_object('line',1,'expectedRoom','102','request',gen_random_uuid(),'adults',2,'children',0));
  begin
    perform public.atithi_calendar(staff,hotel,'move',task||jsonb_build_object('request',gen_random_uuid(),'from',b,'target',a));
    raise exception 'Moved after arrival';
  exception when sqlstate 'PT409' then null; end;
  if public.atithi_calendar(staff,hotel,'calendar',span)#>>'{rooms,1,events,0,state}' is distinct from 'Checked in' then raise exception 'Missing arrival'; end if;
  perform public.atithi_front_desk(boss,hotel,'depart',stay||jsonb_build_object('line',1,'request',gen_random_uuid(),'reason','Invoice pending'));
  if public.atithi_calendar(staff,hotel,'calendar',span)#>>'{rooms,1,events,0,state}' is distinct from 'Completed' then raise exception 'Missing history'; end if;
end $$;
rollback;
