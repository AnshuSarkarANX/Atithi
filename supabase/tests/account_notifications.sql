begin;
do $$
declare
  h uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  guest uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); staff uuid:=gen_random_uuid();
  first_notice uuid; foreign_notice uuid; manager_notice uuid; q uuid; q2 uuid;
  a jsonb;
begin
  if has_function_privilege('authenticated','public.atithi_account_alerts(uuid,text,jsonb)','execute') then raise exception 'Direct access'; end if;
  insert into auth.users(id,email,email_confirmed_at) select u,u::text||'@example.invalid',now() from unnest(array[guest,owner,staff]) u;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (guest,owner,staff);
  insert into atithi_private.properties(id,slug,name,locality,state,status)
    values(h,'unified-mail-one','One','Hill','Assam','published'),(other,'unified-mail-two','Two','Hill','Assam','published');
  insert into atithi_private.property_memberships(property_id,user_id,role) values(h,owner,'owner'),(other,owner,'owner'),(h,staff,'receptionist');
  q:=(public.atithi_messages(guest,'ask',jsonb_build_object('slug','unified-mail-one','request',gen_random_uuid(),'message','First question','alternate',null))->>'id')::uuid;
  q2:=(public.atithi_messages(guest,'ask',jsonb_build_object('slug','unified-mail-two','request',gen_random_uuid(),'message','Second question','alternate',null))->>'id')::uuid;
  a:=public.atithi_account_alerts(owner,'all','{}');
  if a->>'unread'<>'2' or jsonb_array_length(a->'items')<>2 or not exists(select from jsonb_array_elements(a->'items') i where i->>'property_id'=other::text) then raise exception 'Owner aggregate'; end if;
  first_notice:=(a#>>'{items,0,id}')::uuid;
  perform public.atithi_account_alerts(owner,'open_alert',jsonb_build_object('id',first_notice));
  a:=public.atithi_account_alerts(owner,'all','{}');
  if a->>'unread'<>'1' or jsonb_array_length(a->'items')<>2 or not exists(select from jsonb_array_elements(a->'items') i where i->>'id'=first_notice::text and i->>'read_at' is not null) then raise exception 'Read item retained'; end if;
  insert into atithi_private.alerts(property_id,recipient,audience,kind,question)
    values(other,staff,'team','Foreign notice',q2) returning id into foreign_notice;
  insert into atithi_private.alerts(property_id,recipient,audience,kind,question)
    values(h,staff,'manager','Manager notice',q) returning id into manager_notice;
  a:=public.atithi_account_alerts(staff,'all','{}');
  if a->>'unread'<>'1' or jsonb_array_length(a->'items')<>1 then raise exception 'Staff scope'; end if;
  for first_notice in select unnest(array[foreign_notice,manager_notice]) loop
    begin perform public.atithi_account_alerts(staff,'open_alert',jsonb_build_object('id',first_notice)); raise exception 'Unauthorized notice'; exception when sqlstate 'PT404' then null; end;
  end loop;
  perform public.atithi_messages(staff,'answer',jsonb_build_object('hotel',h,'id',q,'message','Yes'));
  if public.atithi_account_alerts(guest,'all','{}')->>'unread'<>'1' then raise exception 'Guest notice'; end if;
  update atithi_private.property_memberships set status='removed',removed_at=clock_timestamp() where user_id=staff;
  if public.atithi_account_alerts(staff,'all','{}')->>'unread'<>'0' then raise exception 'Revoked staff access'; end if;
end $$;
rollback;
