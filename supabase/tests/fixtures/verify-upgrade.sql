do $$
declare
  held public.bookings%rowtype;
  found_booking jsonb;
begin
  if (select count(*) from atithi_private.booking_rooms) <> (select count(*) from public.bookings)
    or exists(select from public.bookings b left join atithi_private.booking_rooms br
      on (b.property_id,b.id,b.room_id)=(br.property_id,br.booking_id,br.room_id) where br.booking_id is null)
    then raise exception 'Missing allocation'; end if;
  if (select count(distinct room_type_id) from public.rooms) <> 3 then
    raise exception 'Distinct rates and capacities collapsed'; end if;
  select * into strict held from public.bookings where status='held';
  found_booking := public.atithi_reserve(held.guest_user_id,held.selections,held.request_id,'retry');
  if found_booking->'quote' is distinct from held.quote or found_booking->>'id' is distinct from held.id::text
    or (found_booking->>'hold_expires_at')::timestamptz is distinct from held.hold_expires_at
    then raise exception 'Legacy hold replay changed'; end if;
  if jsonb_array_length(public.atithi_communication(held.guest_user_id,'mine','{}')) <> 1
    then raise exception 'Lost inquiry'; end if;
end;
$$;
