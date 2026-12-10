create or replace function public.atithi_my_bookings(caller_id uuid, booking_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id, 'room_name',coalesce(b.quote->>'room_name',r.name),
    'guest_name',b.guest_name, 'guest_email',b.guest_email, 'guests',b.guest_count,
    'check_in',b.check_in, 'check_out',b.check_out, 'hold_expires_at',b.hold_expires_at,
    'meal_plan',b.selections->'meal_plan',
    'special_requirements',coalesce(b.selections->>'special_requirements',''),
    'status',case when b.status = 'held' and b.hold_expires_at <= statement_timestamp()
                  then 'expired' else b.status::text end, 'quote',b.quote
  ) order by b.created_at desc,b.id), '[]') from public.bookings b join public.rooms r on r.id=b.room_id
  where b.guest_user_id=caller_id and (booking_id is null or b.id=booking_id);
$$;
