-- Additional synthetic V1 records only for the disposable upgrade rehearsal.
do $$
declare
  owner_id uuid := '61000000-0000-4000-8000-000000000001';
  guest uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  room uuid := '10000000-0000-4000-8000-000000000001';
  selection jsonb;
  reviewed jsonb;
  arrival date := (now() at time zone 'Asia/Kolkata')::date + 20;
begin
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[owner_id,guest,staff]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users;
  insert into atithi_private.role_allowlist values
    (owner_id::text||'@example.invalid','owner'),(staff::text||'@example.invalid','staff'),
    ('unmatched@example.invalid','owner');
  perform public.atithi_communication(guest,'create',jsonb_build_object(
    'request_id',gen_random_uuid(),'message','Arrival time?'));
  update atithi_private.room_categories set advance_booking_enabled=true,advance_percent=12.50;
  selection := jsonb_build_object('room_id',room,'check_in',arrival,'check_out',arrival+2,
    'guest_name','Sample traveller','guests',2,'special_requirements','Quiet room',
    'meals',jsonb_build_object('20000000-0000-4000-8000-000000000001',2));
  reviewed := public.atithi_reserve(guest,selection);
  perform public.atithi_reserve(guest,selection,gen_random_uuid(),reviewed->>'version');
end;
$$;
