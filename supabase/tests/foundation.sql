-- Run as the linked test project's database operator. Any assertion failure aborts
-- the transaction. A successful run rolls back the temporary room and stays.
begin;
set local lock_timeout = '5s';

do $fixtures$
begin
  -- Count the seed identities so other development records can coexist.
  if (select count(*) from public.rooms where (id, code) in (
    ('10000000-0000-4000-8000-000000000001', 'PINE'),
    ('10000000-0000-4000-8000-000000000002', 'VALLEY'),
    ('10000000-0000-4000-8000-000000000003', 'RIDGE')
  )) <> 3 then
    raise exception 'Expected all 3 room fixtures';
  end if;

  if (select count(*) from public.meal_options where (id, code) in (
    ('20000000-0000-4000-8000-000000000001', 'BREAKFAST'),
    ('20000000-0000-4000-8000-000000000002', 'VEG_LUNCH'),
    ('20000000-0000-4000-8000-000000000003', 'VEG_DINNER'),
    ('20000000-0000-4000-8000-000000000004', 'CHICKEN_DINNER')
  )) <> 4 then
    raise exception 'Expected all 4 meal fixtures';
  end if;

  if (select count(*) from public.bookings where is_fixture and guest_user_id is null
    and (id, status) in (
      ('30000000-0000-4000-8000-000000000001', 'confirmed'),
      ('30000000-0000-4000-8000-000000000002', 'cancelled')
    )) <> 2 then
    raise exception 'Expected both dummy bookings';
  end if;
end;
$fixtures$;

do $access$
declare
  relation regclass;
  client_role text;
begin
  foreach relation in array array[
    'public.rooms'::regclass, 'public.meal_options'::regclass, 'public.bookings'::regclass
  ] loop
    if not (select relrowsecurity from pg_class where oid = relation) then
      raise exception 'RLS disabled on %', relation;
    end if;

    foreach client_role in array array['anon', 'authenticated'] loop
      if has_table_privilege(client_role, relation, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        or has_any_column_privilege(client_role, relation, 'SELECT, INSERT, UPDATE, REFERENCES') then
        raise exception '% has direct access to %', client_role, relation;
      end if;
    end loop;
  end loop;

  if not has_table_privilege('service_role', 'public.rooms', 'SELECT')
    or not has_table_privilege('service_role', 'public.meal_options', 'SELECT')
    or has_any_column_privilege('service_role', 'public.bookings', 'SELECT') then
    raise exception 'Unexpected foundation-status read privileges';
  end if;
end;
$access$;

do $stays$
declare
  test_room uuid;
  conflict_name text;
begin
  insert into public.rooms (code, name, capacity, nightly_rate_inr)
  values ('PHASE1-TEST-' || gen_random_uuid(), 'Phase 1 test room', 2, 100.00)
  returning id into test_room;

  insert into public.bookings
    (room_id, is_fixture, guest_name, guest_email, guest_count, nightly_rate_inr,
     check_in, check_out, status)
  values (test_room, true, 'Test guest', 'test@example.invalid', 1, 100.00,
          '2030-01-10', '2030-01-12', 'confirmed');

  begin
    insert into public.bookings
      (room_id, is_fixture, guest_name, guest_email, guest_count, nightly_rate_inr,
       check_in, check_out, status)
    values (test_room, true, 'Test guest', 'test@example.invalid', 1, 100.00,
            '2030-01-11', '2030-01-13', 'awaiting_approval');
    raise exception 'Overlapping stay was accepted';
  exception when exclusion_violation then
    get stacked diagnostics conflict_name = constraint_name;
    if conflict_name <> 'room_stays_do_not_overlap' then
      raise;
    end if;
  end;

  -- Same room, new arrival on the confirmed stay's checkout day.
  insert into public.bookings
    (room_id, is_fixture, guest_name, guest_email, guest_count, nightly_rate_inr,
     check_in, check_out, status)
  values (test_room, true, 'Test guest', 'test@example.invalid', 1, 100.00,
          '2030-01-12', '2030-01-13', 'awaiting_approval');
end;
$stays$;

rollback;
