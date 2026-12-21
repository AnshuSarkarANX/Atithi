begin;
do $$
declare
  hotel uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  dish uuid:=gen_random_uuid();
  room_type uuid;
  day date:=current_date+30;
  policy jsonb:='{"free_through":5,"adult_from":12,"child_percent":50}';
  data jsonb;
  stay jsonb;
  quote jsonb;
  mutation jsonb;
begin
  insert into auth.users(id,email,email_confirmed_at) select id,id::text||'@example.invalid',now() from unnest(array[owner,guest]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (owner,guest);
  perform public.atithi_registration(owner,'create',jsonb_build_object('property_id',hotel,'details','{"name":"Meal fixture","state":"Assam","locality":"Tenga"}'::jsonb));
  update atithi_private.properties set status='published' where id=hotel;
  data:=public.atithi_property_inventory(owner,hotel,'{"kind":"type","name":"Family","beds":"Four beds","capacity":"4","rate":"500","advance":"25"}');
  room_type:=(data->'types'->0->>'id')::uuid;
  perform public.atithi_property_inventory(owner,hotel,jsonb_build_object('kind','room','numbers',array['101'],'floor','1','active',true,'type_id',room_type));
  insert into public.meal_options(property_id,id,code,name,category,price_per_serving_inr)
    values(hotel,dish,'B1','Breakfast','Breakfast',100.02);
  mutation:=jsonb_build_object('kind','meal_policy','revision',(data->>'meal_policy_revision')::integer,'meal_policy',policy);
  begin
    perform public.atithi_property_inventory(guest,hotel,mutation);
    raise exception 'Unauthorized policy write accepted';
  exception when sqlstate 'PT403' then null; end;
  data:=public.atithi_property_inventory(owner,hotel,mutation);
  if data->'meal_policy' is distinct from policy then raise exception 'Meal policy save failed %',data; end if;
  begin
    perform public.atithi_property_inventory(owner,hotel,mutation);
    raise exception 'Stale policy write accepted';
  exception when sqlstate 'PT409' then null; end;
  if not atithi_private.valid_meal_policy(policy) or atithi_private.valid_meal_policy(policy||'{"child_percent":101}') then
    raise exception 'Meal policy validation failed';
  end if;
  if atithi_private.guest_meal_price(100.01,'{"adults":2,"children":[2,7]}'::jsonb,policy) is distinct from 250.03::numeric then
    raise exception 'Meal paise rounding incorrect';
  end if;
  stay:=jsonb_build_object('slug','meal-fixture','check_in',day,'check_out',day+5,'guests',4,
    'name','Fixture','phone','9999999999','requests','','choices',jsonb_build_array(
      jsonb_build_object('type',room_type,'adults',2,'children',jsonb_build_array(2,7),
        'plan',jsonb_build_object('daily',jsonb_build_object(dish,4)),'servings',jsonb_build_object(dish,20))));
  stay:=jsonb_set(stay,'{slug}',to_jsonb((select slug from atithi_private.properties where id=hotel)));
  quote:=public.atithi_checkout(guest,stay,null,null)->'quote';
  if (quote->>'total')::numeric is distinct from 3750.25::numeric or (quote->>'advance')::numeric is distinct from 937.56::numeric
    or (quote->'lines'->0->>'food')::numeric is distinct from 1250.25::numeric then raise exception 'Meal checkout total incorrect %',quote; end if;
  begin
    perform public.atithi_checkout(guest,jsonb_set(stay,'{choices,0,servings}',jsonb_build_object(dish,5)),null,null);
    raise exception 'Forged meal servings accepted';
  exception when sqlstate 'PT400' then null; end;
end $$;
rollback;
