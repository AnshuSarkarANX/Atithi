begin;
do $$
declare
  h uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid();
  staff uuid:=gen_random_uuid();
  boss uuid:=gen_random_uuid();
  other_boss uuid:=gen_random_uuid();
  args jsonb:=jsonb_build_object('slug','letters','request',gen_random_uuid(),'message','Breakfast?','alternate','test@example.invalid');
  scope jsonb:=jsonb_build_object('hotel',h);
  q jsonb;
  a jsonb;
  notice uuid;
  ref uuid:=gen_random_uuid();
  today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if has_function_privilege('authenticated','public.atithi_messages(uuid,text,jsonb)','execute') or
    has_function_privilege('anon','atithi_private.deliver_alerts(boolean)','execute') then raise exception 'Direct access'; end if;
  insert into auth.users(id,email,email_confirmed_at) select u,u::text||'@example.invalid',now() from unnest(array[guest,staff,boss,other_boss]) u;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (guest,staff,boss,other_boss);
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(h,'letters','Letters','Hill','Assam','published'),(other,'other-mail','Other','Hill','Assam','published');
  insert into atithi_private.property_memberships(property_id,user_id,role) values(h,staff,'receptionist'),(h,boss,'manager'),(other,other_boss,'manager');
  q:=public.atithi_messages(guest,'ask',args);
  if public.atithi_messages(guest,'ask',args)<>q then raise exception 'Replay'; end if;
  a:=public.atithi_messages(staff,'unread',scope);
  notice:=(a#>>'{items,0,id}')::uuid;
  if a->>'unread' is distinct from '1' or a#>>'{items,0,question}' is distinct from q->>'id' then raise exception 'Hotel inbox'; end if;
  begin
    perform public.atithi_messages(staff,'questions',jsonb_build_object('hotel',other));
    raise exception 'Cross-hotel read';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_messages(boss,'open_alert',scope||jsonb_build_object('id',notice));
    raise exception 'Other recipient';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.atithi_messages(other_boss,'resolve_question',q||jsonb_build_object('hotel',other));
    raise exception 'Other hotel';
  exception when sqlstate 'PT404' then null; end;
  perform public.atithi_messages(staff,'open_alert',scope||jsonb_build_object('id',notice));
  perform public.atithi_messages(staff,'answer',scope||q||'{"message":"At eight."}');
  begin
    perform public.atithi_messages(boss,'answer',scope||q||'{"message":"Nine."}');
    raise exception 'Second reply';
  exception when sqlstate 'PT409' then null; end;
  perform public.atithi_messages(boss,'resolve_question',scope||q);
  if public.atithi_messages(guest,'questions',q)#>>'{items,0,reply}' is distinct from 'At eight.' or
    public.atithi_messages(guest,'badge','{}')->>'unread'<>'2' then raise exception 'Guest reply'; end if;
  insert into atithi_private.reservations(id,property_id,guest_id,request_id,payload,snapshot,version,expires_at)
    values(ref,h,guest,gen_random_uuid(),jsonb_build_object('check_in',today+1),'{}','test',now()+interval '1 hour');
  begin
    perform public.atithi_messages(staff,'ask',(args-'slug')||jsonb_build_object('booking',ref,'request',gen_random_uuid()));
    raise exception 'Staff guest inquiry accepted';
  exception when sqlstate 'PT403' then null; end;
  update atithi_private.reservations set status='awaiting_approval',decision_by=now()+interval '20 minutes',
    paid_at=now(),payment_id='pay_'||ref where id=ref;
  perform atithi_private.deliver_alerts(true);
  if exists(select from atithi_private.alerts where recipient=staff and booking=ref)
    or not exists(select from atithi_private.alerts where recipient=boss and kind='Approval due soon') then raise exception 'Decision recipients'; end if;
  update atithi_private.reservations set status='confirmed' where id=ref;
  perform atithi_private.deliver_alerts(true);
  update atithi_private.alerts set retry_at=now() where property_id=h;
  perform atithi_private.deliver_alerts();
  perform atithi_private.deliver_alerts();
  if (select count(*) from atithi_private.alerts where booking=ref and kind='Booking confirmed' and recipient=guest)<>1
    or (select count(*) from atithi_private.alerts where booking=ref and kind='Arrival tomorrow')<>3
    or not exists(select from atithi_private.test_mail where alert=notice)
    or (select status from atithi_private.reservations where id=ref)<>'confirmed' then raise exception 'Delivery retry'; end if;
  a:=public.atithi_messages(guest,'unread','{}');
  if jsonb_array_length(a->'items')<>5 or a->>'more'<>'true' then raise exception 'Unread page'; end if;
  for i in 1..21 loop
    perform public.atithi_messages(guest,'ask',args||jsonb_build_object('request',gen_random_uuid()));
  end loop;
  for notice in select id from atithi_private.alerts where recipient=staff loop
    perform public.atithi_messages(staff,'open_alert',scope||jsonb_build_object('id',notice));
  end loop;
  a:=public.atithi_messages(staff,'history',scope);
  if jsonb_array_length(a->'items')<>20 or a->>'more'<>'true' or a->>'unread'<>'0' then raise exception 'History'; end if;
  if exists(select from atithi_private.alerts where booking=ref and kind='Approval due soon' and delivery<>'skipped')
    then raise exception 'Stale deadline sent'; end if;
  update atithi_private.reservations set status='cancelled',refund_state='queued' where id=ref;
  update atithi_private.reservations set refund_state='processed' where id=ref;
  if (select count(*) from atithi_private.alerts where recipient=guest and booking=ref
    and kind in ('Booking cancelled','Refund queued','Refund processed'))<>3 then raise exception 'Refund notices'; end if;
  update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where user_id=staff and status='active';
  for i in 1..5 loop
    update atithi_private.alerts set retry_at=now() where property_id=h and delivery='queued';
    perform atithi_private.deliver_alerts(true);
  end loop;
  if not exists(select from atithi_private.alerts where recipient=staff and delivery='skipped') then raise exception 'Revoked mail'; end if;
  if not exists(select from atithi_private.alerts where recipient=guest and booking=ref and kind='Refund processed'
    and delivery='failed' and attempts=5 and retry_at is null) then raise exception 'Exhausted delivery'; end if;
  begin
    perform public.atithi_messages(staff,'unread',scope);
    raise exception 'Revoked access';
  exception when sqlstate 'PT403' then null; end;
end $$;
rollback;
