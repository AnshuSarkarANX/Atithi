-- Deterministic development fixtures. Replays preserve existing records.
begin;

insert into public.rooms (id, code, name, capacity, nightly_rate_inr) values
  ('10000000-0000-4000-8000-000000000001', 'PINE', 'Pine Twin', 2, 1800.00),
  ('10000000-0000-4000-8000-000000000002', 'VALLEY', 'Valley Double', 2, 2200.00),
  ('10000000-0000-4000-8000-000000000003', 'RIDGE', 'Ridge Family Room', 4, 3200.00)
on conflict (id) do nothing;

insert into public.meal_options (id, code, name, price_per_serving_inr, category) values
  ('20000000-0000-4000-8000-000000000001', 'BREAKFAST', 'Breakfast', 150.00, 'Breakfast'),
  ('20000000-0000-4000-8000-000000000002', 'VEG_LUNCH', 'Vegetarian lunch', 250.00, 'Lunch'),
  ('20000000-0000-4000-8000-000000000003', 'VEG_DINNER', 'Vegetarian dinner', 250.00, 'Dinner'),
  ('20000000-0000-4000-8000-000000000004', 'CHICKEN_DINNER', 'Chicken dinner', 350.00, 'Dinner')
on conflict (id) do nothing;

insert into public.bookings
  (id, room_id, is_fixture, guest_name, guest_email, guest_count, check_in, check_out, nightly_rate_inr, status)
select fixture.id::uuid, room.id, true, fixture.name, fixture.email, fixture.guests,
       fixture.arrival::date, fixture.departure::date, room.nightly_rate_inr, fixture.status::public.booking_status
from (values
  ('30000000-0000-4000-8000-000000000001', 'PINE', 'Sample Guest A', 'guest-a@example.invalid', 2, '2026-01-12', '2026-01-14', 'confirmed'),
  ('30000000-0000-4000-8000-000000000002', 'RIDGE', 'Sample Guest B', 'guest-b@example.invalid', 3, '2026-01-18', '2026-01-21', 'cancelled')
) as fixture(id, room_code, name, email, guests, arrival, departure, status)
join public.rooms room on room.code = fixture.room_code
on conflict (id) do nothing;

commit;
