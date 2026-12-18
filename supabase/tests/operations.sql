begin;
do $$
declare
  person uuid := gen_random_uuid();
  other_person uuid := gen_random_uuid();
  hotel uuid := gen_random_uuid();
  key jsonb := jsonb_build_object('property_id',hotel);
  details jsonb := '{"name":"Pine Inn","kind":"Hotel","description":"Sample stay","address":"Hill Road",
    "locality":"Tenga","city":"Tenga","district":"West Kameng","state":"Arunachal Pradesh",
    "pin":"790116","phone":"9999999999","room_type":"Double","room_number":"101","capacity":"2","rate":"1500.75"}';
  result jsonb;
  path text := hotel::text||'/sample.jpg';
  second uuid := gen_random_uuid();
  change jsonb;
  today date:=(now() at time zone 'Asia/Kolkata')::date;
  filters jsonb:=jsonb_build_object('hotel',hotel,'start',today,'end',today+1);
  ref uuid:=gen_random_uuid();
  unit uuid;
  employee uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email,email_confirmed_at) values(person,person::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id=person;
  perform public.atithi_registration(person,'create',jsonb_build_object('property_id',second,
    'details','{"name":"Second","meal":null}'::jsonb));
  perform public.atithi_registration(person,'create',key||jsonb_build_object('details',details));
  insert into storage.objects(bucket_id,name) values('property-covers',path);
  perform public.atithi_registration(person,'cover',key||jsonb_build_object('revision',1,'path',path));
  perform public.atithi_registration(person,'publish',key||'{"revision":2}');

  insert into auth.users(id,email,email_confirmed_at) select u,u::text||'@example.invalid',now() from unnest(array[employee,other_person]) u;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (employee,other_person);
  insert into atithi_private.operators values(other_person);
  insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,employee,'receptionist');
  if has_function_privilege('authenticated','public.atithi_operations(uuid,text,jsonb)','execute') then raise exception 'Browser access'; end if;
  begin
    perform public.atithi_operations(employee,'export',filters);
    raise exception 'Receptionist export';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_operations(other_person,'report',filters);
    raise exception 'Global report access';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_operations(person,'overview','{}');
    raise exception 'Owner platform access';
  exception when sqlstate 'PT403' then null; end;
  select id into unit from public.rooms where property_id=hotel;
  result:=public.atithi_front_desk(person,hotel,'create',jsonb_build_object('source','phone','name','Guest','phone','9999999999',
    'arrival',today,'departure',today+2,'request',gen_random_uuid(),'rooms',jsonb_build_array(
      jsonb_build_object('unit',unit,'price','3001.51','adults',1,'children',0))));
  perform public.atithi_front_desk(person,hotel,'receipt',result||jsonb_build_object('request',gen_random_uuid(),'amount','501.50','method','cash'));
  insert into atithi_private.reservations(id,property_id,guest_id,request_id,payload,snapshot,version,expires_at,status,paid_at,payment_id,order_id,refund_state)
    values(ref,hotel,employee,gen_random_uuid(),jsonb_build_object('check_in',today,'check_out',today+1),
      '{"total":"1000.00","advance":"250.25","lines":[]}', 'test',now(),'cancelled',now(),'pay_fixture','order_fixture','processed');
  perform public.atithi_failed_payment('order_fixture','pay_bad');
  perform public.atithi_failed_payment('order_fixture','pay_bad');
  result:=public.atithi_operations(person,'export',filters);
  if result is distinct from public.atithi_operations(person,'report',filters) or not result @>
    '{"totals":{"advance":"250.25","refunded":"250.25","offline":"501.50","net":"501.50","due":"2500.01","cancelled":1,"failures":1},
      "performance":[{"used":2,"capacity":2,"revenue":"3001.51","adr":"1500.76","revpar":"1500.76"}]}'
    then raise exception 'Ledger mismatch %',result; end if;
  change:=jsonb_build_object('hotel',hotel,'revision',3,'reason','Review','request',gen_random_uuid());
  perform public.atithi_operations(other_person,'pause',change);
  perform public.atithi_operations(other_person,'pause',change);
  begin
    perform public.atithi_registration(person,'resume',key||'{"revision":4}');
    raise exception 'Owner bypass';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_operations(other_person,'clear',change||jsonb_build_object('revision',4,'request',gen_random_uuid()));
  if not exists(select from atithi_private.properties where id=hotel and status='paused' and not platform_paused) then raise exception 'Unexpected publication'; end if;
  perform public.atithi_registration(person,'resume',key||'{"revision":5}');
  change:=jsonb_build_object('target',person,'reason','Test','request',gen_random_uuid());
  perform public.atithi_operations(other_person,'suspend',change);
  if public.atithi_access_enabled(person) then raise exception 'Suspended'; end if;
  perform public.atithi_operations(other_person,'restore',change||jsonb_build_object('request',gen_random_uuid()));
  if not public.atithi_access_enabled(person) then raise exception 'Restored'; end if;
  update atithi_private.reservations set refund_state='failed',refund_id='rfnd_fixture',attempts=10 where id=ref;
  perform public.atithi_operations(other_person,'retry',change||jsonb_build_object('target',ref,'request',gen_random_uuid()));
  if not exists(select from atithi_private.reservations where id=ref and refund_state='pending' and refund_id='rfnd_fixture' and attempts=0)
    then raise exception 'Refund identity changed'; end if;
  result:=public.atithi_operations(other_person,'overview','{}');
  if jsonb_array_length(result->'events')<>5 then raise exception 'Audit mismatch'; end if;
  change:=jsonb_build_object('hotel',hotel,'revision',6,'target',second,'reason','Check duplicate','request',gen_random_uuid());
  perform public.atithi_operations(other_person,'flag',change);
  if not exists(select from atithi_private.duplicate_listings where property_id=hotel and original=second) then raise exception 'Duplicate link missing'; end if;
  perform public.atithi_operations(other_person,'dismiss',change||jsonb_build_object('request',gen_random_uuid()));
  change:=jsonb_build_object('city','Sample Town','district','Sample District','state','Assam','priority',99,
    'request',gen_random_uuid(),'reason','Test destination');
  perform public.atithi_operations(other_person,'destination',change);
  perform public.atithi_operations(other_person,'remove',change||jsonb_build_object('request',gen_random_uuid()));
  if exists(select from atithi_private.destinations where city='Sample Town') then raise exception 'Removal failed'; end if;
  begin
    perform public.atithi_operations(other_person,'suspend',jsonb_build_object('target',other_person,'reason','Test','request',gen_random_uuid()));
    raise exception 'Operator lockout';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_front_desk(person,hotel,'arrive',jsonb_build_object('request',gen_random_uuid(),
    'id',(select id from atithi_private.reservations where property_id=hotel and source='phone'),'line',1,'adults',1,'children',0));
  update atithi_private.reservations set payload=payload||jsonb_build_object('check_in',today-3,'check_out',today-1)
    where property_id=hotel and source='phone';
  update atithi_private.guest_stays set arrived_at=now()-interval '3 days' where property_id=hotel;
  result:=public.atithi_operations(person,'report',filters||jsonb_build_object('start',today-3,'end',today-1));
  if not result @> '{"performance":[{"basis":"Actual","used":3,"revenue":"3001.51"}]}'
    then raise exception 'Historical overstay or offline rounding mismatch'; end if;
end $$;
rollback;
