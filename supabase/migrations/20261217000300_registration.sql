-- Owner-managed listings. A draft can exist before its address or room is known.
alter table atithi_private.properties
  alter column locality drop not null, alter column state drop not null,
  add constraint listed_address check (status='draft' or (locality is not null and state is not null)),
  add column registration jsonb not null default '{}'::jsonb,
  add column cover_path text,
  add column revision integer not null default 0,
  add column platform_paused boolean not null default false check (not platform_paused or status='paused'),
  add constraint property_cover_prefix check (cover_path like id::text || '/%');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('property-covers','property-covers',false,4194304,array['image/jpeg','image/png','image/webp']);

create function atithi_private.registration_defaults() returns jsonb
language sql immutable set search_path='' as $$
  select '{"confirmation":"instant","advance":"0","cancellation":"flexible",
           "arrival":"14:00","departure":"11:00"}'::jsonb
$$;
revoke all on function atithi_private.registration_defaults() from public,anon,authenticated,service_role;

create function public.atithi_registration(caller_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid := (payload->>'property_id')::uuid;
  p atithi_private.properties%rowtype;
  form jsonb := payload->'details';
  defaults jsonb := atithi_private.registration_defaults();
  policy jsonb;
  category uuid;
  missing text[];
  first_room boolean;
begin
  if not exists(select from atithi_private.verified_accounts where id=caller_id) then
    raise sqlstate 'PT403' using message='Sign in with a verified Google account.';
  end if;
  if operation='read' and hotel is null then
    return jsonb_build_object('defaults',defaults);
  end if;

  if operation='create' then
    if nullif(btrim(form->>'name'),'') is null or hotel is null then
      raise sqlstate 'PT400' using message='Enter a hotel name to save your draft.';
    end if;
    insert into atithi_private.properties(id,slug,name,registration)
      values(hotel,'hotel-'||hotel::text,form->>'name',form)
      on conflict(id) do nothing;
    if found then
      insert into atithi_private.property_memberships(property_id,user_id,role) values(hotel,caller_id,'owner');
      insert into atithi_private.inventory_settings(property_id,hold_minutes) values(hotel,30);
    end if;
  end if;

  select * into p from atithi_private.properties where id=hotel for update;
  if not found or not exists(select from atithi_private.active_memberships
      where property_id=hotel and user_id=caller_id and role='owner') then
    raise sqlstate 'PT403' using message='Owner access is required for this listing.';
  end if;
  if operation='create' and p.registration is distinct from form then
    raise sqlstate 'PT409' using message='Draft already saved. Reopen it from My hotels.';
  end if;
  if operation='create' and p.revision>0 then
    operation := 'read';
  end if;
  if operation not in ('read','create') and (payload->>'revision')::integer is distinct from p.revision then
    raise sqlstate 'PT409' using message='This listing changed. Reload the saved version before continuing.';
  end if;
  if operation in ('save','cover') and p.status='published' then
    raise sqlstate 'PT409' using message='Pause the listing before changing registration details.';
  end if;

  if operation in ('save','create') then
    if p.status='paused' then
      -- Already materialized inventory belongs to its own editor.
      form := (form - array['room_type','room_number','capacity','rate','meal','policies']) ||
        (select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(p.registration)
          where key in ('room_type','room_number','capacity','rate','meal','policies'));
    end if;
    if nullif(btrim(form->>'name'),'') is null then
      raise sqlstate 'PT400' using message='Enter a hotel name.';
    end if;
    p.name := form->>'name';
    p.locality := nullif(form->>'locality','');
    p.state := nullif(form->>'state','');
    if p.status='paused' and (p.locality is null or p.state is null) then
      raise sqlstate 'PT400' using message='Keep the locality and state on a paused listing.';
    end if;
    p.registration := form;
  elsif operation='cover' then
    p.cover_path := payload->>'path';
    if p.cover_path is null or p.cover_path not like hotel::text||'/%' or not exists(
      select from storage.objects where bucket_id='property-covers' and name=p.cover_path
    ) then raise sqlstate 'PT400' using message='Upload a cover photo for this hotel.'; end if;
  elsif operation='pause' then
    if p.status<>'published' then raise sqlstate 'PT409' using message='Only published listings can be paused.'; end if;
    p.status := 'paused';
  elsif operation not in ('read','publish','resume') then
    raise sqlstate 'PT400' using message='Unknown listing action.';
  end if;

  form := jsonb_strip_nulls(jsonb_build_object('name',p.name,'locality',p.locality,'state',p.state)) || p.registration;
  first_room := p.status='draft';
  policy := defaults || coalesce(form->'policies','{}'::jsonb);
  select array_agg(field) into missing from unnest(array[
    'name','kind','description','address','locality','city','district','state','pin','phone'
  ]) field where nullif(btrim(form->>field),'') is null;
  if p.cover_path is null or not exists(select from storage.objects
    where bucket_id='property-covers' and name=p.cover_path) then
    missing := array_append(missing,'cover');
  end if;
  if first_room then
    if nullif(btrim(form->>'room_type'),'') is null or nullif(btrim(form->>'room_number'),'') is null
      or coalesce(form->>'capacity','') !~ '^[1-9][0-9]{0,4}$'
      or coalesce(form->>'rate','') !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' then
      missing := array_append(missing,'room');
    end if;
  elsif not exists(select from public.rooms where property_id=hotel and active and capacity>0 and nightly_rate_inr>=0) then
    missing := array_append(missing,'active_room');
  end if;

  if operation in ('publish','resume') then
    if p.platform_paused or (operation='publish' and p.status<>'draft')
        or (operation='resume' and p.status<>'paused') then
      raise sqlstate 'PT409' using message='This listing cannot be opened by the owner right now.';
    end if;
    if cardinality(missing)>0 or form->>'pin' !~ '^[1-9][0-9]{5}$'
        or form->>'phone' !~ '^[0-9]{10}$' then
      raise sqlstate 'PT400' using message='Complete the required details, cover photo and priced room first.';
    end if;
    if first_room then
      insert into atithi_private.room_categories(property_id,name,advance_booking_enabled,advance_percent)
        values(hotel,form->>'room_type',true,(policy->>'advance')::numeric) returning id into category;
      insert into public.rooms(property_id,category_id,code,name,capacity,nightly_rate_inr)
        values(hotel,category,form->>'room_number',form->>'room_type',(form->>'capacity')::smallint,(form->>'rate')::numeric);
      if form->'meal'->>'name' is not null then
        insert into public.meal_options(property_id,code,name,category,price_per_serving_inr)
          values(hotel,'FIRST',form->'meal'->>'name',form->'meal'->>'category',(form->'meal'->>'price')::numeric);
      end if;
    end if;
    p.status := 'published';
  end if;

  if operation<>'read' then
    update atithi_private.properties set name=p.name,locality=p.locality,state=p.state,
      registration=p.registration,cover_path=p.cover_path,status=p.status,
      revision=revision+1 where id=hotel returning revision into p.revision;
  end if;
  return jsonb_build_object('property_id',hotel,'status',p.status,'revision',p.revision,
    'details',form,'defaults',defaults,'policies',policy,'cover_path',p.cover_path,
    'platform_paused',p.platform_paused,'missing',coalesce(missing,array[]::text[]));
end;
$$;
revoke all on function public.atithi_registration(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_registration(uuid,text,jsonb) to service_role;

-- V1 public calls still target Moi Achhin only. Preserve replay of a hold
-- made before a pause, while blocking new quotes and allocations.
alter function public.atithi_availability(date,date,integer) set schema atithi_private;
alter function public.atithi_reserve(uuid,jsonb,uuid,text) set schema atithi_private;
revoke all on function atithi_private.atithi_availability(date,date,integer),
  atithi_private.atithi_reserve(uuid,jsonb,uuid,text) from public,anon,authenticated,service_role;

create function public.atithi_availability(arrival date,departure date,guests integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  result := atithi_private.atithi_availability(arrival,departure,guests);
  if not exists(select from atithi_private.properties where id=atithi_private.legacy_property() and status='published') then
    return result || '{"rooms":[],"meals":[]}'::jsonb;
  end if;
  return result;
end;
$$;
create function public.atithi_reserve(caller_id uuid,selection jsonb,request_key uuid default null,reviewed_quote text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform 1 from atithi_private.properties where id=atithi_private.legacy_property() and status='published' for share;
  if not found and not exists(select from public.bookings where property_id=atithi_private.legacy_property()
      and guest_user_id=caller_id and request_id=request_key) then
    raise sqlstate 'PT409' using message='Online bookings are paused for this hotel.';
  end if;
  return atithi_private.atithi_reserve(caller_id,selection,request_key,reviewed_quote);
end;
$$;
revoke all on function public.atithi_availability(date,date,integer),
  public.atithi_reserve(uuid,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.atithi_availability(date,date,integer),
  public.atithi_reserve(uuid,jsonb,uuid,text) to service_role;
