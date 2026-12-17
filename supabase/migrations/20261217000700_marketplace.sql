-- Starter editorial destinations. Published properties also supply search locations.
create table atithi_private.destinations (
  city text not null, district text not null, state text not null, priority integer not null,
  primary key(city,district,state)
);
revoke all on atithi_private.destinations from public,anon,authenticated,service_role;
insert into atithi_private.destinations values
  ('Tenga','West Kameng','Arunachal Pradesh',1),
  ('Tawang','Tawang','Arunachal Pradesh',2),
  ('Bomdila','West Kameng','Arunachal Pradesh',3),
  ('Shillong','East Khasi Hills','Meghalaya',4),
  ('Guwahati','Kamrup Metropolitan','Assam',5),
  ('Jaipur','Jaipur','Rajasthan',6),
  ('Kolkata','Kolkata','West Bengal',7),
  ('Bengaluru','Bengaluru Urban','Karnataka',8),
  ('Chennai','Chennai','Tamil Nadu',9),
  ('Shimla','Shimla','Himachal Pradesh',10);

create view atithi_private.market_listings as
  select p.id,p.slug,p.name,p.cover_path,p.locality,p.state,
    coalesce(p.registration->>'city',p.locality) city,
    coalesce(p.registration->>'district',d.district) district,
    coalesce(p.registration->>'kind','Hotel') kind,
    coalesce(p.registration->'facilities','[]'::jsonb) facilities,
    atithi_private.registration_defaults() || coalesce(p.registration->'policies','{}'::jsonb) policy,
    exists(select from public.meal_options m where m.property_id=p.id and m.active and m.category='Breakfast') breakfast
  from atithi_private.properties p left join lateral (
    select district from atithi_private.destinations where lower(city)=lower(p.locality)
      and lower(state)=lower(p.state) order by priority limit 1
  ) d on true where p.status='published';
revoke all on atithi_private.market_listings from public,anon,authenticated,service_role;

-- The service receives candidates. Only the Edge Function projects public offers.
create function public.atithi_marketplace(term text,arrival date default null,departure date default null,
  listing text default null,recent text[] default '{}')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  needle text := lower(btrim(term));
  suggestions jsonb;
begin
  if needle is null or length(needle)>500 then raise sqlstate 'PT400' using message='Check your destination.'; end if;
  if arrival is null and departure is null then
    with places as (
      select city,district,state,priority from atithi_private.destinations
      union all select city,district,state,20 from atithi_private.market_listings
      union all select locality,district,state,21 from atithi_private.market_listings
    ), choices as (
      select city as name,concat_ws(', ',city,nullif(district,city),state) label,null::text slug,min(priority) ranking
      from places group by city,district,state
      union all select name,concat_ws(', ',name,city,nullif(district,city),state),slug,30 from atithi_private.market_listings
    )
    select coalesce(jsonb_agg(jsonb_build_object('name',name,'label',label,'slug',slug) order by position,ranking,label,slug),'[]')
    into suggestions from (
      select *,strpos(lower(label),needle) as position from choices where strpos(lower(label),needle)>0
      order by position,ranking,label,slug limit 10
    ) matches;
    return jsonb_build_object('suggestions',suggestions,'recent',(
      select coalesce(jsonb_agg(jsonb_build_object('name',name,'label',concat_ws(', ',name,city,state),'slug',slug)
        order by array_position(recent,slug)),'[]') from atithi_private.market_listings where slug=any(recent)));
  end if;
  if needle='' or arrival is null or departure is null or arrival<(statement_timestamp() at time zone 'Asia/Kolkata')::date
    or departure<=arrival then raise sqlstate 'PT400' using message='Choose a destination and valid future stay dates.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'slug',p.slug,'name',p.name,'kind',p.kind,'location',concat_ws(', ',nullif(p.locality,p.city),p.city,nullif(p.district,p.city),p.state),
      'cover',p.cover_path,'facilities',p.facilities,'breakfast',p.breakfast,
      'confirmation',p.policy->>'confirmation','cancellation',p.policy->>'cancellation',
      'deadline',case p.policy->>'cancellation'
        when 'flexible' then arrival::timestamp at time zone 'Asia/Kolkata'
        when 'moderate' then ((arrival+(p.policy->>'arrival')::time) at time zone 'Asia/Kolkata') - interval '48 hours'
        when 'strict' then ((arrival+(p.policy->>'arrival')::time) at time zone 'Asia/Kolkata') - interval '168 hours' end,
      'rank',case when lower(p.name)=needle then 0 when needle in (lower(p.locality),lower(p.city)) then 1
        when strpos(lower(p.name),needle)=1 then 2 else 3 end,
      'candidates',atithi_private.stay_candidates(p.id,arrival,departure)
    ) order by p.slug),'[]')
    from atithi_private.market_listings p where
      (listing is not null and p.slug=listing) or (listing is null and (
        strpos(lower(concat_ws(', ',p.name,p.city,nullif(p.district,p.city),p.state)),needle)>0 or
        strpos(lower(concat_ws(', ',p.locality,nullif(p.district,p.locality),p.state)),needle)>0)));
end;
$$;
revoke all on function public.atithi_marketplace(text,date,date,text,text[]) from public,anon,authenticated;
grant execute on function public.atithi_marketplace(text,date,date,text,text[]) to service_role;
