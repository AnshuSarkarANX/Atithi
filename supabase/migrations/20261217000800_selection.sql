-- Service-only projection for a published property. No physical inventory in the browser.
create function public.atithi_hotel_selection(listing text,arrival date,departure date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  hotel atithi_private.properties%rowtype;
  offer jsonb;
begin
  select * into hotel from atithi_private.properties where slug=listing;
  if not found or hotel.status='draft' then return '{"status":"unavailable"}'; end if;
  if hotel.status='paused' then return '{"status":"paused"}'; end if;
  offer := public.atithi_marketplace(listing,arrival,departure,listing)->0;
  return offer || jsonb_build_object(
    'status','published',
    'address',concat_ws(', ',hotel.registration->>'address',offer->>'location',hotel.registration->>'pin'),
    'description',hotel.registration->>'description',
    'phone',hotel.registration->>'phone',
    'checkin',coalesce(hotel.registration->'policies'->>'arrival',atithi_private.registration_defaults()->>'arrival'),
    'checkout',coalesce(hotel.registration->'policies'->>'departure',atithi_private.registration_defaults()->>'departure'),
    'details',(select coalesce(jsonb_object_agg(t.id,jsonb_build_object('beds',t.beds,'photos',t.photos)),'{}')
      from atithi_private.room_types t where t.property_id=hotel.id
      and exists(select from public.rooms r where r.room_type_id=t.id and r.active)),
    'meals',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,
      'category',m.category,'price',m.price_per_serving_inr::text) order by m.category,m.name,m.id),'[]')
      from public.meal_options m where m.property_id=hotel.id and m.active and m.category is not null)
  );
end;
$$;
revoke all on function public.atithi_hotel_selection(text,date,date) from public,anon,authenticated;
grant execute on function public.atithi_hotel_selection(text,date,date) to service_role;
