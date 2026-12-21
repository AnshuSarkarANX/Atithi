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
  result jsonb;
begin
  if has_function_privilege('authenticated','public.atithi_front_desk(uuid,uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.atithi_front_desk(uuid,uuid,text,jsonb)','execute') then raise exception 'Direct access'; end if;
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
  if stay<>public.atithi_front_desk(staff,hotel,'create',details) then raise exception 'Create retry'; end if;
  begin
    perform public.atithi_front_desk(staff,hotel,'create',details||jsonb_build_object('request',gen_random_uuid(),'source','walk_in'));
    raise exception 'Double booked';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.atithi_front_desk(staff,atithi_private.legacy_property(),'read','{}');
    raise exception 'Access leaked';
  exception when sqlstate 'PT403' then null; end;
  task:=stay||jsonb_build_object('request',gen_random_uuid(),'line',1,'adults',1,'children',1);
  perform public.atithi_front_desk(staff,hotel,'arrive',task);
  result:=public.atithi_front_desk(staff,hotel,'read','{}');
  if result->>'present'<>'2' or result->>'occupied'<>'1' or result->'bookings'->0->>'due'<>'3000.25' then raise exception 'Partial arrival'; end if;
  perform public.atithi_front_desk(staff,hotel,'arrive',task||jsonb_build_object('request',gen_random_uuid(),'line',2,'children',0));
  task:=stay||jsonb_build_object('request',gen_random_uuid(),'line',1,'reason','');
  perform public.atithi_front_desk(staff,hotel,'depart',task);
  result:=public.atithi_front_desk(staff,hotel,'read','{}');
  if result->>'present'<>'1' or result->>'occupied'<>'1' or jsonb_array_length(result->'units')<>1 then raise exception 'Partial checkout'; end if;
  task:=stay||jsonb_build_object('request',gen_random_uuid(),'method','cash','amount','2000.15');
  perform public.atithi_front_desk(staff,hotel,'receipt',task);
  perform public.atithi_front_desk(staff,hotel,'receipt',task);
  if public.atithi_front_desk(staff,hotel,'read','{}')->'bookings'->0->>'due'<>'1000.10' then raise exception 'Duplicate receipt'; end if;
  begin
    perform public.atithi_front_desk(staff,hotel,'receipt',task||jsonb_build_object('request',gen_random_uuid()));
    raise exception 'Overpayment';
  exception when sqlstate 'PT409' then null; end;
  task:=stay||jsonb_build_object('request',gen_random_uuid(),'line',2,'reason','Approved invoice');
  begin
    perform public.atithi_front_desk(staff,hotel,'depart',task);
    raise exception 'Reception bypass';
  exception when sqlstate 'PT409' then null; end;
  update atithi_private.reservations set payload=payload||jsonb_build_object('check_out',today-1) where id=(stay->>'id')::uuid;
  if public.atithi_front_desk(staff,hotel,'read','{}')->'bookings'->0->'rooms'->1->>'overdue'<>'true' then raise exception 'Missed overdue'; end if;
  perform public.atithi_front_desk(boss,hotel,'depart',task);
  perform public.atithi_front_desk(staff,hotel,'receipt',stay||jsonb_build_object('request',gen_random_uuid(),'method','upi','amount','1000.10'));
  stay:=public.atithi_front_desk(staff,hotel,'create',details||jsonb_build_object('request',gen_random_uuid(),'source','external'));
  for n in 1..2 loop
    perform public.atithi_front_desk(staff,hotel,'no_show',stay||jsonb_build_object('request',gen_random_uuid(),'line',n,'reason',''));
  end loop;
  if (select status from atithi_private.reservations where id=(stay->>'id')::uuid)<>'no_show' then raise exception 'No show'; end if;
  perform public.atithi_front_desk(staff,hotel,'create',details||jsonb_build_object('request',gen_random_uuid(),'source','walk_in'));
  if public.atithi_front_desk(staff,hotel,'read','{}')->>'present'<>'4' then raise exception 'Walk-in count'; end if;
  update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where user_id=staff and status='active';
  begin
    perform public.atithi_front_desk(staff,hotel,'read','{}');
    raise exception 'Revoked access';
  exception when sqlstate 'PT403' then null; end;
end;
$$;
rollback;
