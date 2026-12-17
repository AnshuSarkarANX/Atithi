-- A milestone survives later edits and deletions. An absent key means skipped.
create table atithi_private.profile_milestones (
  property_id uuid references atithi_private.properties(id) on delete cascade,
  section text check (section in ('facilities','meal','policies')),
  earned_at timestamptz not null default now(),
  primary key(property_id,section)
);
revoke all on atithi_private.profile_milestones from public, anon, authenticated, service_role;

create function atithi_private.credit_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into atithi_private.profile_milestones(property_id,section)
    select new.id,k from unnest(array['facilities','meal','policies']) k
    where new.registration ? k on conflict do nothing;
  return new;
end;
$$;
revoke all on function atithi_private.credit_profile() from public,anon,authenticated,service_role;
create trigger credit_profile after insert or update of registration on atithi_private.properties
  for each row execute function atithi_private.credit_profile();
insert into atithi_private.profile_milestones(property_id,section)
  select id,k from atithi_private.properties cross join unnest(array['facilities','meal','policies']) k
  where registration ? k;
insert into atithi_private.profile_milestones(property_id,section)
  select distinct property_id,'meal' from public.meal_options on conflict do nothing;

-- Keep Phase 04 validation and lifecycle rules. Only fill a missing section on an existing listing.
alter function public.atithi_registration(uuid,text,jsonb) set schema atithi_private;
revoke all on function atithi_private.atithi_registration(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.atithi_registration(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid := (payload->>'property_id')::uuid;
  saved jsonb;
  optional jsonb := payload->'details';
  section_name text;
  dish jsonb;
begin
  if operation <> 'complete' then
    return atithi_private.atithi_registration(caller_id,operation,payload);
  end if;
  -- The underlying read verifies the owner and locks the property through commit.
  saved := atithi_private.atithi_registration(caller_id,'read',payload);
  if saved->>'status'='draft' or saved->>'revision' is distinct from payload->>'revision' then
    raise sqlstate 'PT409' using message='Reload this listing before continuing.';
  end if;
  select key into section_name from jsonb_object_keys(optional) key;
  if section_name is null or section_name not in ('facilities','meal','policies') or optional-section_name <> '{}' then
    raise sqlstate 'PT400' using message='Choose one profile section.';
  end if;
  if exists(select from atithi_private.profile_milestones where property_id=hotel and section=section_name) then
    raise sqlstate 'PT409' using message='This section is already complete. Return to the dashboard.';
  end if;
  dish := optional->'meal';
  if dish->>'name' is not null then
    insert into public.meal_options(property_id,code,name,category,price_per_serving_inr)
      values(hotel,'FIRST',dish->>'name',dish->>'category',(dish->>'price')::numeric);
  end if;
  if section_name='policies' and hotel<>atithi_private.legacy_property() then
    update atithi_private.room_categories set advance_percent=(optional->'policies'->>'advance')::numeric
      where property_id=hotel and name=saved->'details'->>'room_type';
  end if;
  update atithi_private.properties set registration=registration||optional,revision=revision+1 where id=hotel;
  return atithi_private.atithi_registration(caller_id,'read',payload);
end;
$$;
revoke all on function public.atithi_registration(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_registration(uuid,text,jsonb) to service_role;

alter function public.atithi_team(uuid,text,jsonb) set schema atithi_private;
revoke all on function atithi_private.atithi_team(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function public.atithi_team(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb := atithi_private.atithi_team(caller_id,operation,payload);
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  hotels jsonb;
begin
  if operation <> 'read' then return result; end if;
  select coalesce(jsonb_agg(item || jsonb_build_object(
    'status',p.status,'platform_paused',p.platform_paused,'cover_path',p.cover_path,
    'location',concat_ws(', ',p.locality,nullif(p.registration->>'city',p.locality),p.state),
    'completed',coalesce((select jsonb_agg(section order by section) from atithi_private.profile_milestones
      where property_id=p.id),'[]'),
    'missing',case when p.status='draft' then array_remove(array[
      case when not (p.registration ?& array['kind','description','phone']) then 'Property details' end,
      case when not (p.registration ?& array['address','locality','city','district','state','pin']) then 'Address' end,
      case when not (p.registration ?& array['room_type','room_number','capacity','rate']) then 'Priced room' end,
      case when not exists(select from storage.objects where bucket_id='property-covers' and name=p.cover_path)
        then 'Cover photo' end],null) end,
    'rooms',(select count(*) from public.rooms where property_id=p.id and active),
    'activity',stats.counts
  ) order by p.name,p.id),'[]') into hotels
  from jsonb_array_elements(result->'hotels') item
  join atithi_private.properties p on p.id=(item->>'id')::uuid
  cross join lateral (
    select jsonb_build_object(
      'arrivals',count(*) filter(where status='confirmed' and check_in=today),
      'tomorrow',count(*) filter(where status='confirmed' and check_in=today+1),
      'departures',count(*) filter(where status='confirmed' and check_out=today),
      'pending',count(*) filter(where status='awaiting_approval'),
      'reserved',count(distinct room_id) filter(where status='confirmed' and check_in<=today and check_out>today)
    ) counts from public.bookings where property_id=p.id and status in ('confirmed','awaiting_approval')
  ) stats;
  return result || jsonb_build_object('hotels',hotels,'as_of',statement_timestamp());
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;
