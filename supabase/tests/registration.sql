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
  legacy uuid := atithi_private.legacy_property();
  day date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if has_function_privilege('authenticated','public.atithi_registration(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.atithi_registration(uuid,text,jsonb)','execute') then
    raise exception 'Browser access to registration'; end if;
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[person,other_person]) id;
  begin
    perform public.atithi_registration(person,'create',key||jsonb_build_object('details',details));
    raise exception 'Unverified account created hotel';
  exception when sqlstate 'PT403' then null; end;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (person,other_person);
  result := public.atithi_registration(person,'create',key||'{"details":{"name":"Pine Inn"}}');
  if result->>'status'<>'draft' or not exists(select from atithi_private.active_memberships
    where property_id=hotel and user_id=person and role='owner') then raise exception 'Incomplete first save'; end if;
  if public.atithi_registration(person,'create',key||'{"details":{"name":"Pine Inn"}}')<>result then
    raise exception 'Create replay changed draft'; end if;
  insert into atithi_private.property_memberships values(hotel,other_person,'manager');
  begin
    perform public.atithi_registration(other_person,'save',key||'{"revision":1,"details":{"name":"Forged"}}');
    raise exception 'Manager modified registration';
  exception when sqlstate 'PT403' then null; end;
  perform public.atithi_registration(person,'save',key||jsonb_build_object('revision',1,'details',details));
  begin
    perform public.atithi_registration(person,'publish',key||'{"revision":2}');
    raise exception 'Published without cover';
  exception when sqlstate 'PT400' then null; end;
  if (public.atithi_registration(person,'read',key)->'details')<>details then raise exception 'Lost draft'; end if;
  begin
    perform public.atithi_registration(person,'cover',key||jsonb_build_object('revision',2,'path',legacy::text||'/other.jpg'));
    raise exception 'Foreign photo accepted';
  exception when sqlstate 'PT400' then null; end;
  -- Metadata fixture only, rolled back with this test.
  insert into storage.objects(bucket_id,name) values('property-covers',path);
  perform public.atithi_registration(person,'cover',key||jsonb_build_object('revision',2,'path',path));
  perform public.atithi_registration(person,'save',key||jsonb_build_object('revision',3,'details',details-'rate'));
  begin
    perform public.atithi_registration(person,'publish',key||'{"revision":4}');
    raise exception 'Published without rate';
  exception when sqlstate 'PT400' then null; end;
  perform public.atithi_registration(person,'save',key||jsonb_build_object('revision',4,'details',details));
  result := public.atithi_registration(person,'publish',key||'{"revision":5}');
  if result->>'status'<>'published' or result->'policies'<>atithi_private.registration_defaults()
    or not exists(select from public.rooms r join atithi_private.room_categories c on r.category_id=c.id
      where r.property_id=hotel and r.capacity=2 and r.nightly_rate_inr=1500.75 and c.advance_percent=0
      and c.advance_booking_enabled) then raise exception 'Default publication failed'; end if;
  begin
    perform public.atithi_registration(person,'pause',key||'{"revision":5}');
    raise exception 'Stale write accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_registration(person,'pause',key||'{"revision":6}');
  update public.rooms set active=false where property_id=hotel;
  begin
    perform public.atithi_registration(person,'resume',key||'{"revision":7}');
    raise exception 'Resumed with no active room';
  exception when sqlstate 'PT400' then null; end;
  update public.rooms set active=true where property_id=hotel;
  update atithi_private.properties set platform_paused=true where id=hotel;
  begin
    perform public.atithi_registration(person,'resume',key||'{"revision":7}');
    raise exception 'Owner overrode platform pause';
  exception when sqlstate 'PT409' then null; end;
  update atithi_private.properties set platform_paused=false where id=hotel;
  result := public.atithi_registration(person,'resume',key||'{"revision":7}');
  if result->>'status'<>'published' or (select count(*) from public.rooms where property_id=hotel)<>1 then
    raise exception 'Resume duplicated inventory'; end if;
  update atithi_private.properties set status='paused' where id=legacy;
  if public.atithi_availability(day,day+1,1)->'rooms'<>'[]' then raise exception 'Paused inventory visible'; end if;
  begin
    perform public.atithi_reserve(person,'{}');
    raise exception 'Paused quote allowed';
  exception when sqlstate 'PT409' then null; end;
end;
$$;
rollback;
