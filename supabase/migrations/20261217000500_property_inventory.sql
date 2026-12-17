-- Preserve V1 physical labels and category policies. A type owns its beds and gallery.
alter table atithi_private.room_types
  add column label text check (length(btrim(label)) between 1 and 100),
  add column beds text check (length(btrim(beds)) between 1 and 200),
  add column photos text[] not null default '{}' check (cardinality(photos)<=8);

create table atithi_private.unit_floors (
  property_id uuid not null, room_id uuid primary key, floor text not null check(length(floor)<=40),
  foreign key(property_id,room_id) references public.rooms(property_id,id) on delete cascade
);
revoke all on atithi_private.unit_floors from public,anon,authenticated,service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('room-photos','room-photos',false,4194304,array['image/jpeg','image/png','image/webp']);

-- A rate or capacity change updates all linked units in the same statement.
do $$
declare old_key name;
begin
  select conname into strict old_key from pg_constraint
    where conrelid='public.rooms'::regclass and confrelid='atithi_private.room_types'::regclass;
  execute format('alter table public.rooms drop constraint %I',old_key);
end;
$$;
alter table public.rooms add constraint room_type_values
  foreign key(property_id,room_type_id,category_id,capacity,nightly_rate_inr)
  references atithi_private.room_types(property_id,id,category_id,capacity,nightly_rate_inr) on update cascade;

create view atithi_private.inventory_types as
  select t.property_id,t.id,coalesce(t.label,c.name) as name,t.beds,t.photos,t.capacity,
    t.nightly_rate_inr::text rate,case when c.advance_booking_enabled then c.advance_percent::text end advance,
    t.xmin::text||'-'||c.xmin::text as version
  from atithi_private.room_types t join atithi_private.room_categories c on c.id=t.category_id;
revoke all on atithi_private.inventory_types from public,anon,authenticated,service_role;

create function public.atithi_property_inventory(caller_id uuid, hotel uuid, change jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  p atithi_private.properties%rowtype;
  kind text := change->>'kind';
  item uuid := (change->>'id')::uuid;
  expected text := change->>'version';
  category uuid;
  target atithi_private.room_types%rowtype;
  unit public.rooms%rowtype;
  number text;
  path text := change->>'path';
  floor_name text := coalesce(change->>'floor','');
  today date := (now() at time zone 'Asia/Kolkata')::date;
  advance numeric := (change->>'advance')::numeric;
  removed text;
begin
  if change is not null then
    perform 1 from atithi_private.properties where id=hotel for update;
  end if;
  select * into p from atithi_private.properties where id=hotel and status in ('published','paused');
  if not found or not exists(select from atithi_private.active_memberships
    where user_id=caller_id and property_id=hotel and role in ('owner','manager')) then
    raise sqlstate 'PT403' using message='Inventory requires owner or manager access to a published or paused hotel.';
  end if;

  if change is not null then
    if kind in ('type','photo','remove_photo') and item is not null then
      select t.* into target from atithi_private.room_types t join atithi_private.room_categories c on c.id=t.category_id
        where t.id=item and t.property_id=hotel and t.xmin::text||'-'||c.xmin::text=expected for update of t,c;
      if not found then raise sqlstate 'PT409' using message='Room type changed. Refresh and reopen it.'; end if;
    end if;
    if kind='type' then
      if exists(select from atithi_private.inventory_types t where t.property_id=hotel
        and lower(t.name)=lower(change->>'name') and t.id is distinct from item) then
        raise sqlstate 'PT409' using message='Choose a different room type name.';
      end if;
      if item is null then
        insert into atithi_private.room_categories(property_id,name,advance_booking_enabled,advance_percent)
          values(hotel,change->>'name',advance is not null,advance) returning id into category;
        insert into atithi_private.room_types(property_id,category_id,label,beds,capacity,nightly_rate_inr)
          values(hotel,category,change->>'name',change->>'beds',(change->>'capacity')::smallint,(change->>'rate')::numeric);
      else
        category := target.category_id;
        perform 1 from public.rooms where property_id=hotel and room_type_id=item for update;
        if target.capacity>(change->>'capacity')::int and exists(
          select from public.rooms r join public.bookings b on b.room_id=r.id
          where r.property_id=hotel and r.room_type_id=item and b.check_out>today and b.guest_count>(change->>'capacity')::int
          and (b.status in ('confirmed','awaiting_approval') or (b.status='held' and b.hold_expires_at>now()))) then
          raise sqlstate 'PT409' using message='This capacity would exclude guests on an existing booking or hold.';
        end if;
        if exists(select from atithi_private.room_types where category_id=category and id<>item) then
          -- V1 categories can contain several types. Isolate the edited policy.
          insert into atithi_private.room_categories(property_id,name,advance_booking_enabled,advance_percent)
            values(hotel,change->>'name',advance is not null,advance) returning id into category;
        else
          update atithi_private.room_categories set advance_booking_enabled=advance is not null,advance_percent=advance
            where id=category and property_id=hotel;
        end if;
        update atithi_private.room_types set label=change->>'name',beds=change->>'beds',category_id=category,
          capacity=(change->>'capacity')::smallint,nightly_rate_inr=(change->>'rate')::numeric where id=item and property_id=hotel;
      end if;
    elsif kind in ('photo','remove_photo') then
      if item is null or path is null or path not like hotel::text||'/'||item::text||'/%' then
        raise sqlstate 'PT400' using message='Invalid room photo.';
      end if;
      if kind='photo' then
        if cardinality(target.photos)>=8 or path=any(target.photos) or not exists(
          select from storage.objects where bucket_id='room-photos' and name=path) then
          raise sqlstate 'PT409' using message='Check the photo and the eight-photo limit.';
        end if;
        update atithi_private.room_types set photos=array_append(photos,path) where id=item and property_id=hotel;
      else
        if not (path=any(target.photos)) then raise sqlstate 'PT409' using message='Photo already removed.'; end if;
        update atithi_private.room_types set photos=array_remove(photos,path) where id=item and property_id=hotel;
        removed := path;
      end if;
    elsif kind='room' then
      select * into target from atithi_private.room_types where property_id=hotel and id=(change->>'type_id')::uuid for share;
      if not found then raise sqlstate 'PT400' using message='Choose a room type from this hotel.'; end if;
      if jsonb_array_length(change->'numbers') not between 1 and 100 or
        (item is not null and jsonb_array_length(change->'numbers')<>1) then
        raise sqlstate 'PT400' using message='Enter one to 100 room numbers.';
      end if;
      if item is not null then
        select * into unit from public.rooms where property_id=hotel and id=item and xmin::text=expected for update;
        if not found then raise sqlstate 'PT409' using message='Room changed. Refresh and reopen it.'; end if;
        if (not (change->>'active')::boolean or target.id<>unit.room_type_id or unit.code<>change->'numbers'->>0)
          and exists(select from public.bookings where property_id=hotel and room_id=item and check_out>today
            and (status in ('confirmed','awaiting_approval') or (status='held' and hold_expires_at>now()))) then
          raise sqlstate 'PT409' using message='Resolve this room’s bookings and holds before changing its number, type or availability.';
        end if;
        if p.status='published' and unit.active and not (change->>'active')::boolean
          and not exists(select from public.rooms where property_id=hotel and active and id<>item) then
          raise sqlstate 'PT409' using message='Add another active room or pause the hotel first.';
        end if;
      end if;
      for number in select btrim(value) from jsonb_array_elements_text(change->'numbers') loop
        if exists(select from public.rooms where property_id=hotel and lower(code)=lower(number) and id is distinct from item) then
          raise sqlstate 'PT409' using message='Room number already exists in this hotel. No rooms were saved.';
        end if;
        if item is null then
          insert into public.rooms(property_id,code,name,category_id,room_type_id,capacity,nightly_rate_inr,active)
            values(hotel,number,coalesce(target.label,(select name from atithi_private.room_categories where id=target.category_id)),
              target.category_id,target.id,target.capacity,target.nightly_rate_inr,(change->>'active')::boolean) returning * into unit;
        else
          update public.rooms set code=number,room_type_id=target.id,category_id=target.category_id,capacity=target.capacity,
            nightly_rate_inr=target.nightly_rate_inr,active=(change->>'active')::boolean
            where id=item and property_id=hotel returning * into unit;
        end if;
        insert into atithi_private.unit_floors values(hotel,unit.id,floor_name)
          on conflict(room_id) do update set floor=excluded.floor;
      end loop;
    elsif kind='meal' then
      if item is null then
        insert into public.meal_options(property_id,code,name,category,price_per_serving_inr,active)
          values(hotel,change->>'code',change->>'name',change->>'category',(change->>'price')::numeric,(change->>'active')::boolean);
      else
        update public.meal_options set name=change->>'name',category=change->>'category',
          price_per_serving_inr=(change->>'price')::numeric, active=(change->>'active')::boolean
          where property_id=hotel and id=item and xmin::text=expected;
        if not found then raise sqlstate 'PT409' using message='Meal changed. Refresh and reopen it.'; end if;
      end if;
      insert into atithi_private.profile_milestones(property_id,section) values(hotel,'meal') on conflict do nothing;
    else raise sqlstate 'PT400' using message='Unknown inventory action.';
    end if;
  end if;
  return jsonb_build_object('property_id',hotel,'name',p.name,'removed',removed,
    'types',(select coalesce(jsonb_agg(to_jsonb(t) order by t.name,t.capacity,t.id),'[]')
      from atithi_private.inventory_types t where property_id=hotel),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.code,'version',r.xmin::text,
      'type_id',r.room_type_id,'active',r.active,'floor',coalesce(f.floor,'')) order by r.code),'[]')
      from public.rooms r left join atithi_private.unit_floors f on f.room_id=r.id where r.property_id=hotel),
    'meals',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'code',m.code,'version',m.xmin::text,
      'name',m.name,'category',m.category,'price',m.price_per_serving_inr::text,'active',m.active) order by m.category,m.name),'[]')
      from public.meal_options m where m.property_id=hotel));
exception when unique_violation then
  raise sqlstate 'PT409' using message='This hotel already uses that room number, type name or meal code.';
end;
$$;
revoke all on function public.atithi_property_inventory(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_property_inventory(uuid,uuid,jsonb) to service_role;
