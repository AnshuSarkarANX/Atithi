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
  result := public.atithi_team(person,'read',key);
  if jsonb_array_length(result->'hotels')<>2 or result->'hotels'->0->'completed'<>'[]'
    or result->'hotels'->0->>'rooms'<>'1' then raise exception 'Bad dashboard'; end if;
  change := key||'{"revision":3,"details":{"facilities":["Wi-Fi"]}}';
  begin
    perform public.atithi_registration(other_person,'complete',change);
    raise exception 'Allowed stranger';
  exception when sqlstate 'PT403' then null; end;
  perform public.atithi_registration(person,'complete',change);
  begin
    perform public.atithi_registration(person,'complete',change);
    raise exception 'Stale revision accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.atithi_registration(person,'complete',change||'{"revision":4}');
    raise exception 'Duplicate accepted';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_registration(person,'complete',key||'{"revision":4,"details":{"meal":null}}');
  perform public.atithi_registration(person,'complete',key||jsonb_build_object('revision',5,
    'details',jsonb_build_object('policies',atithi_private.registration_defaults())));
  update atithi_private.properties set registration=registration-'facilities' where id=hotel;
  result := public.atithi_team(person,'read',key);
  if result->'hotels'->0->'completed'<>'["facilities","meal","policies"]'
    or result->'hotels'->1->'completed'<>'["meal"]' then raise exception 'Lost or leaked credit'; end if;
end;
$$;
rollback;
