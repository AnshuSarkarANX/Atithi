begin;
do $$
declare
  person uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  hotel uuid;
  data jsonb;
  first_type jsonb;
  other_type jsonb;
  change jsonb;
  path text;
  new_type jsonb := '{"kind":"type","name":"Double","beds":"1 queen","capacity":"2","rate":"1499.50","advance":"20"}';
begin
  if has_function_privilege('authenticated','public.atithi_property_inventory(uuid,uuid,jsonb)','execute') then
    raise exception 'Browser RPC access'; end if;
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[person,staff]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
    from auth.users where id in (person,staff);
  foreach hotel in array array[a,b] loop
    perform public.atithi_registration(person,'create',jsonb_build_object('property_id',hotel,
      'details','{"name":"Hill","state":"Assam","locality":"Town"}'::jsonb));
    update atithi_private.properties set status='published' where id=hotel;
    data := public.atithi_property_inventory(person,hotel,new_type);
    other_type := data->'types'->0;
    change := jsonb_build_object('kind','room','numbers',array['101','102'],'floor','1','active',true,'type_id',other_type->>'id');
    data := public.atithi_property_inventory(person,hotel,change);
    if jsonb_array_length(data->'rooms')<>2 or data->'rooms'->0->>'floor'<>'1' then raise exception 'Wrong units'; end if;
  end loop;
  insert into atithi_private.property_memberships values(a,staff,'receptionist');
  begin
    perform public.atithi_property_inventory(staff,a);
    raise exception 'Receptionist allowed';
  exception when sqlstate 'PT403' then null; end;
  update atithi_private.property_memberships set role='manager' where user_id=staff;
  begin
    perform public.atithi_property_inventory(staff,b);
    raise exception 'Other hotel allowed';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_property_inventory(person,a,change);
    raise exception 'Foreign type allowed';
  exception when sqlstate 'PT400' then null; end;
  first_type := public.atithi_property_inventory(staff,a)->'types'->0;
  begin
    perform public.atithi_property_inventory(staff,a,change||jsonb_build_object('type_id',first_type->>'id','numbers',array['103','101']));
    raise exception 'Duplicate allowed';
  exception when sqlstate 'PT409' then null; end;
  data := public.atithi_property_inventory(staff,a,new_type||jsonb_build_object('id',first_type->>'id',
    'version',first_type->>'version','capacity','3','rate','1800.25'));
  if (select count(*) from public.rooms where property_id=a and capacity=3 and nightly_rate_inr=1800.25)<>2
    or (select count(*) from public.rooms where property_id=b and capacity=2)<>2 then raise exception 'Wrong propagation'; end if;
  first_type := data->'types'->0;
  insert into public.bookings(property_id,room_id,is_fixture,guest_name,guest_email,guest_count,check_in,check_out,nightly_rate_inr,status)
    values(a,(data->'rooms'->0->>'id')::uuid,true,'Fixture','test@example.invalid',3,current_date+2,current_date+4,1800.25,'confirmed');
  begin
    perform public.atithi_property_inventory(person,a,new_type||jsonb_build_object('id',first_type->>'id',
      'version',first_type->>'version'));
    raise exception 'Capacity below reservation accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.atithi_property_inventory(person,a,jsonb_build_object('kind','room','type_id',first_type->>'id',
      'id',data->'rooms'->0->>'id','version',data->'rooms'->0->>'version','numbers',array['101'],'active',false));
    raise exception 'Deactivated reserved room';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_property_inventory(person,b,jsonb_build_object('kind','room','type_id',other_type->>'id',
    'id',public.atithi_property_inventory(person,b)->'rooms'->0->>'id',
    'version',public.atithi_property_inventory(person,b)->'rooms'->0->>'version','numbers',array['101'],'active',false));
  begin
    perform public.atithi_property_inventory(person,b,jsonb_build_object('kind','room','type_id',other_type->>'id',
      'id',public.atithi_property_inventory(person,b)->'rooms'->1->>'id',
      'version',public.atithi_property_inventory(person,b)->'rooms'->1->>'version','numbers',array['102'],'active',false));
    raise exception 'Disabled last active room';
  exception when sqlstate 'PT409' then null; end;
  path := a::text||'/'||(first_type->>'id')||'/sample.jpg';
  insert into storage.objects(bucket_id,name) values ('room-photos',path);
  change := jsonb_build_object('kind','photo','id',first_type->>'id','path',path,'version',first_type->>'version');
  data := public.atithi_property_inventory(person,a,change);
  if data->'types'->0->'photos'->>0<>path then raise exception 'Photo missing'; end if;
  perform public.atithi_property_inventory(person,a,change||jsonb_build_object('kind','remove_photo','version',data->'types'->0->>'version'));
  data := public.atithi_property_inventory(staff,a,'{"kind":"meal","code":"BR","name":"Toast","category":"Breakfast","price":"60.25","active":true}');
  if data->'meals'->0->>'price'<>'60.25' or not exists(select from atithi_private.profile_milestones where property_id=a and section='meal')
    or exists(select from atithi_private.profile_milestones where property_id=b) then raise exception 'Incorrect meal'; end if;
  begin
    perform public.atithi_property_inventory(staff,a,jsonb_build_object('kind','meal','id',data->'meals'->0->>'id',
      'version','0','name','Stale','category','Dinner','price','0','active',false));
    raise exception 'Stale edit';
  exception when sqlstate 'PT409' then null; end;
end;
$$;
rollback;
