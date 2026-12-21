begin;
do $test$
declare
  guest uuid := gen_random_uuid();
  other_guest uuid := gen_random_uuid();
  owner_id uuid := gen_random_uuid();
  booking uuid := gen_random_uuid();
  room uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  key uuid := gen_random_uuid();
  body jsonb := jsonb_build_object('request_id',key,'message','Arrival time?','contact_email','alternate@example.invalid');
  target jsonb;
  notice jsonb;
  notices jsonb;
  browser_role text;
begin
  foreach browser_role in array array['anon','authenticated'] loop
    if has_function_privilege(browser_role,'public.atithi_communication(uuid,text,jsonb)','EXECUTE') or
      has_function_privilege(browser_role,'public.atithi_unread_notifications(uuid)','EXECUTE') or
      has_function_privilege(browser_role,'public.atithi_notification_page(uuid,boolean,integer)','EXECUTE') or
      has_schema_privilege(browser_role,'atithi_private','USAGE') then raise exception 'Direct client access'; end if;
  end loop;
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[guest,other_guest,owner_id]) id;
  insert into atithi_private.role_allowlist values (owner_id::text||'@example.invalid','owner');
  begin
    perform public.atithi_communication(guest,'create',body);
    raise exception 'Missing Google identity accepted';
  exception when sqlstate 'PT403' then null; end;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('sub',id,'email',id::text||'@example.invalid','email_verified',true)
    from unnest(array[guest,other_guest,owner_id]) id;
  target := public.atithi_communication(guest,'create',body);
  if target <> public.atithi_communication(guest,'create',body) then raise exception 'Retry duplicated inquiry'; end if;
  begin
    perform public.atithi_communication(guest,'create',body || '{"message":"Changed"}');
    raise exception 'Idempotency key reused for a different message';
  exception when sqlstate 'PT409' then null; end;
  if public.atithi_communication(owner_id,'owner_inquiries',target)->0->>'sender_email' is distinct from guest::text||'@example.invalid'
    or public.atithi_communication(guest,'mine',target)->0->>'contact_email' is distinct from 'alternate@example.invalid' then
    raise exception 'Incorrect sender or contact';
  end if;
  begin
    perform public.atithi_communication(other_guest,'mine',target);
    raise exception 'Another guest read inquiry';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.atithi_communication(other_guest,'reply',target || '{"reply":"Forged"}');
    raise exception 'Guest replied as owner';
  exception when sqlstate 'PT403' then null; end;
  notices := public.atithi_communication(owner_id,'notifications','{}');
  if jsonb_array_length(notices) <> 1 or notices->0->>'inquiry_id' <> target->>'id' then raise exception 'Invalid owner receipt'; end if;
  notice := jsonb_build_object('id', notices->0->'id');
  if public.atithi_unread_notifications(owner_id) <> '{"unread_count":1}'::jsonb then raise exception 'Missing unread receipt'; end if;
  begin
    perform public.atithi_communication(guest,'read',notice);
    raise exception 'Guest marked owner notification read';
  exception when sqlstate 'PT404' then null; end;
  perform public.atithi_communication(owner_id,'read',notice);
  if public.atithi_notification_page(owner_id,false,0) <> '[]'::jsonb or
    not public.atithi_notification_page(owner_id,true,0) @> jsonb_build_array(notice) then raise exception 'Owner read item failed to move'; end if;
  if public.atithi_unread_notifications(owner_id) <> '{"unread_count":0}'::jsonb then raise exception 'Read receipt still counted'; end if;
  if public.atithi_communication(owner_id,'notifications','{}')->0->>'read_at' is null then raise exception 'Read not recorded'; end if;
  perform public.atithi_communication(owner_id,'reply',target || '{"reply":"After noon."}');
  perform public.atithi_communication(owner_id,'reply',target || '{"reply":"After noon."}');
  perform public.atithi_communication(owner_id,'resolve',target);
  perform public.atithi_communication(owner_id,'resolve',target);
  if public.atithi_communication(guest,'mine',target)->0->>'reply' is distinct from 'After noon.' or
    public.atithi_communication(guest,'mine',target)->0->>'resolved_at' is null then raise exception 'Incomplete resolution'; end if;
  begin
    perform public.atithi_communication(owner_id,'reply',target || '{"reply":"Replacement"}');
    raise exception 'Reply overwritten';
  exception when sqlstate 'PT409' then null; end;
  if jsonb_array_length(public.atithi_communication(guest,'notifications','{}')) <> 2 then raise exception 'Duplicate guest notification'; end if;
  update atithi_private.role_allowlist set role='staff' where email=owner_id::text||'@example.invalid';
  update atithi_private.notifications set read_at=null where id=(notice->>'id')::uuid;
  if public.atithi_unread_notifications(owner_id) <> '{"unread_count":0}'::jsonb then raise exception 'Revoked owner retained unread count'; end if;
  if public.atithi_notification_page(owner_id,false,0) <> '[]'::jsonb then raise exception 'Staff received owner-only item'; end if;
  begin
    perform public.atithi_communication(owner_id,'owner_inquiries',target);
    raise exception 'Revoked owner retained access';
  exception when sqlstate 'PT403' then null; end;
  if public.atithi_communication(owner_id,'notifications','{}') <> '[]'::jsonb then raise exception 'Staff received owner alert'; end if;

  insert into atithi_private.room_categories(id,name) values(category,category::text);
  insert into public.rooms(id,code,name,capacity,nightly_rate_inr,category_id) values(room,room::text,'Test room',2,100,category);
  insert into public.bookings(id,room_id,guest_user_id,guest_name,guest_email,guest_count,check_in,check_out,nightly_rate_inr,status)
    values(booking,room,guest,'Test guest','test@example.invalid',1,current_date+2,current_date+3,100,'awaiting_approval');
  if exists(select from atithi_private.notifications where booking_id=booking) then raise exception 'Premature confirmation'; end if;
  update public.bookings set status='confirmed' where id=booking;
  update public.bookings set status='confirmed' where id=booking;
  update public.bookings set status='awaiting_approval' where id=booking;
  update public.bookings set status='confirmed' where id=booking;
  notices := public.atithi_communication(guest,'notifications','{}');
  if jsonb_array_length(notices) <> 3 or not notices @> jsonb_build_array(jsonb_build_object('booking_id',booking,'kind','booking_confirmed'))
    or public.atithi_communication(other_guest,'notifications','{}') <> '[]'::jsonb then raise exception 'Confirmation duplicated or misdirected'; end if;
  with added as (
    insert into atithi_private.inquiries(sender_id,request_id,sender_email,message)
    select guest,gen_random_uuid(),'synthetic@example.invalid','Test question' from generate_series(1,22) returning id
  )
  insert into atithi_private.notifications(recipient_id,kind,inquiry_id)
  select guest,'inquiry_replied',id from added;
  if public.atithi_unread_notifications(guest) <> '{"unread_count":25}'::jsonb or
    public.atithi_unread_notifications(other_guest) <> '{"unread_count":0}'::jsonb or
    jsonb_array_length(public.atithi_communication(guest,'notifications','{"page":1}')) <> 5 then
    raise exception 'Unread count or notification history crosses page or account boundaries';
  end if;
  if jsonb_array_length(public.atithi_notification_page(guest,false,4)) <> 5 or
    public.atithi_notification_page(guest,true,0) <> '[]'::jsonb then raise exception 'Unread pagination is incorrect'; end if;
  update atithi_private.notifications set read_at=now() where id in (
    select id from atithi_private.notifications where recipient_id=guest order by created_at desc,id limit 22
  );
  if jsonb_array_length(public.atithi_notification_page(guest,false,0)) <> 3 or
    jsonb_array_length(public.atithi_notification_page(guest,true,1)) <> 2 or
    public.atithi_notification_page(other_guest,true,0) <> '[]'::jsonb or
    exists(select from jsonb_array_elements(public.atithi_notification_page(guest,false,0)) n where n->>'read_at' is not null) or
    exists(select from jsonb_array_elements(public.atithi_notification_page(guest,true,0)) n where n->>'read_at' is null) then
    raise exception 'Read status or recipient filter applied after paging';
  end if;
end;
$test$;
rollback;
