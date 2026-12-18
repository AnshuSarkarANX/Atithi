-- Marketplace messages stay separate from V1 global roles and inboxes.
create table atithi_private.questions(
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references atithi_private.properties,
  guest uuid not null references auth.users,
  sender text not null,
  alternate text check(length(alternate)<=254),
  request uuid not null,
  booking uuid,
  message text not null check(length(btrim(message)) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp(),
  reply text check(length(btrim(reply)) between 1 and 2000),
  replied_by uuid,
  replied_at timestamptz,
  resolved_by uuid,
  resolved_at timestamptz,
  unique(guest,request),unique(property_id,id),
  foreign key(property_id,booking) references atithi_private.reservations(property_id,id)
);
create index hotel_questions on atithi_private.questions(property_id,created_at desc);
create table atithi_private.alerts(
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null,
  recipient uuid not null references auth.users,
  audience text not null check(audience in ('guest','team','manager')),
  kind text not null,
  question uuid,
  booking uuid,
  deadline timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  attempts int not null default 0,
  retry_at timestamptz default now(),
  delivery text not null default 'queued' check(delivery in ('queued','captured','failed','skipped')),
  check(num_nonnulls(question,booking)=1),
  foreign key(property_id,question) references atithi_private.questions(property_id,id),
  foreign key(property_id,booking) references atithi_private.reservations(property_id,id)
);
create unique index unique_alert on atithi_private.alerts
  (property_id,recipient,audience,kind,coalesce(question,booking));
create index recipient_alerts on atithi_private.alerts(recipient,property_id,created_at desc);
create index queued_mail on atithi_private.alerts(retry_at) where delivery='queued';
create table atithi_private.test_mail(
  alert uuid primary key references atithi_private.alerts,
  destination text not null check(destination like '%@example.invalid'),
  subject text not null,body text not null,captured_at timestamptz default clock_timestamp()
);
revoke all on atithi_private.questions,atithi_private.alerts,atithi_private.test_mail from public,anon,authenticated,service_role;

create function atithi_private.notify_hotel(hotel uuid,event_name text,question_id uuid,ref uuid,
  person uuid,team_scope text,deadline_at timestamptz default null)
returns void language sql set search_path='' as $$
  insert into atithi_private.alerts(property_id,recipient,audience,kind,question,booking,deadline)
    select hotel,u.id,u.scope,event_name,question_id,ref,deadline_at from (
      select person id,'guest'::text scope where person is not null
      union all
      select user_id,team_scope from atithi_private.active_memberships where property_id=hotel
        and (team_scope='team' or (team_scope='manager' and role in ('owner','manager')))
    ) u on conflict do nothing;
$$;
revoke all on function atithi_private.notify_hotel(uuid,text,uuid,uuid,uuid,text,timestamptz) from public,anon,authenticated,service_role;

create function atithi_private.booking_alerts() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.source<>'online' then return new; end if;
  if tg_op='INSERT' then
    perform atithi_private.notify_hotel(new.property_id,'Booking requested',null,new.id,new.guest_id,null);
    return new;
  end if;
  if new.paid_at is not null and old.paid_at is null then
    perform atithi_private.notify_hotel(new.property_id,'Payment received',null,new.id,new.guest_id,'manager');
  end if;
  if new.status<>old.status and new.status in ('confirmed','awaiting_approval','declined','cancelled','expired') then
    perform atithi_private.notify_hotel(new.property_id,case new.status
      when 'confirmed' then 'Booking confirmed' when 'awaiting_approval' then 'Awaiting hotel approval'
      when 'declined' then 'Booking declined' when 'cancelled' then 'Booking cancelled' else 'Booking expired' end,
      null,new.id,new.guest_id,case when new.status='awaiting_approval' then 'manager'
        when new.status='expired' and old.status='held' then null else 'team' end,
      case when new.status='awaiting_approval' then new.decision_by end);
  end if;
  if new.refund_state<>old.refund_state and new.refund_state<>'none' then
    perform atithi_private.notify_hotel(new.property_id,'Refund '||new.refund_state,null,new.id,new.guest_id,'manager');
  end if;
  return new;
end;
$$;
revoke all on function atithi_private.booking_alerts() from public,anon,authenticated,service_role;
create trigger booking_alerts after insert or update of status,paid_at,refund_state on atithi_private.reservations
  for each row execute function atithi_private.booking_alerts();

-- Test transport writes only to the private mailbox. No recipient email or free-form text leaves the database.
create function atithi_private.deliver_alerts(simulate_failure boolean default false)
returns void language plpgsql set search_path='' as $$
declare
  a atithi_private.alerts%rowtype;
  r atithi_private.reservations%rowtype;
  today date:=(statement_timestamp() at time zone 'Asia/Kolkata')::date;
begin
  for r in select * from atithi_private.reservations where
    (status='confirmed' and (payload->>'check_in')::date=today+1)
    or (status='awaiting_approval' and decision_by>now() and decision_by<=now()+interval '30 minutes')
  loop
    if r.status='confirmed' then
      perform atithi_private.notify_hotel(r.property_id,'Arrival tomorrow',null,r.id,r.guest_id,'team');
    else
      perform atithi_private.notify_hotel(r.property_id,'Approval due soon',null,r.id,null,'manager',r.decision_by);
    end if;
  end loop;
  for a in select * from atithi_private.alerts where delivery='queued' and retry_at<=now()
    order by retry_at,id limit 100 for update skip locked
  loop
    if (a.kind='Approval due soon' and not exists(select from atithi_private.reservations
          where id=a.booking and status='awaiting_approval' and decision_by>now())) or
      (a.kind='Arrival tomorrow' and not exists(select from atithi_private.reservations
          where id=a.booking and status='confirmed' and (payload->>'check_in')::date=today+1)) or
      not exists(select from atithi_private.verified_accounts where id=a.recipient) or
      (a.audience<>'guest' and not exists(select from atithi_private.active_memberships
        where property_id=a.property_id and user_id=a.recipient and (a.audience='team' or role in ('owner','manager')))) then
      update atithi_private.alerts set delivery='skipped',retry_at=null where id=a.id;
      continue;
    end if;
    begin
      if simulate_failure then raise exception 'Test transport unavailable'; end if;
      insert into atithi_private.test_mail(alert,destination,subject,body)
        select a.id,a.recipient::text||'@example.invalid','Atithi · '||a.kind,
          p.name||' · '||a.kind||coalesce(' · '||to_char(a.deadline at time zone 'Asia/Kolkata','DD Mon YYYY HH24:MI')||' IST','')
          ||' · Reference '||coalesce(a.question,a.booking)::text
        from atithi_private.properties p where p.id=a.property_id on conflict do nothing;
      update atithi_private.alerts set delivery='captured',attempts=attempts+1,retry_at=null where id=a.id;
    exception when others then
      update atithi_private.alerts set attempts=attempts+1,delivery=case when attempts>=4 then 'failed' else 'queued' end,
        retry_at=case when attempts<4 then now()+interval '1 minute'*(1<<attempts) end where id=a.id;
    end;
  end loop;
end;
$$;
revoke all on function atithi_private.deliver_alerts(boolean) from public,anon,authenticated,service_role;
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('atithi-test-alerts','* * * * *','select atithi_private.deliver_alerts()');
  end if;
end $$;

create function public.atithi_messages(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid:=(payload->>'hotel')::uuid;
  target uuid:=(payload->>'id')::uuid;
  ref uuid:=(payload->>'booking')::uuid;
  token uuid:=(payload->>'request')::uuid;
  sender_email text;
  staff text;
  q atithi_private.questions%rowtype;
  page_no int:=coalesce((payload->>'page')::int,0);
  page_size int:=case when operation='unread' then 5 else 20 end;
  items jsonb;
  unread int;
  title text;
begin
  select email into sender_email from atithi_private.verified_accounts where id=caller_id;
  if sender_email is null then raise sqlstate 'PT403' using message='Verified Google sign-in required.'; end if;
  if page_no not between 0 and 999999 then raise sqlstate 'PT400' using message='Invalid page.'; end if;
  if hotel is not null then
    select m.role,p.name into staff,title from atithi_private.active_memberships m
      join atithi_private.properties p on p.id=m.property_id where m.user_id=caller_id and m.property_id=hotel and p.status<>'draft';
    if staff is null then raise sqlstate 'PT403' using message='Hotel inbox access unavailable.'; end if;
  end if;
  if operation='ask' and hotel is null then
    if ref is not null then
      select property_id into hotel from atithi_private.reservations where id=ref and guest_id=caller_id;
    else
      select id into hotel from atithi_private.properties where slug=payload->>'slug' and status='published';
    end if;
    if hotel is null then raise sqlstate 'PT404' using message='Hotel or booking unavailable.'; end if;
    insert into atithi_private.questions(property_id,guest,sender,alternate,request,booking,message)
      values(hotel,caller_id,sender_email,payload->>'alternate',token,ref,payload->>'message')
      on conflict(guest,request) do nothing returning * into q;
    if not found then
      select * into strict q from atithi_private.questions where guest=caller_id and request=token;
      if q.property_id<>hotel or q.booking is distinct from ref or q.message<>payload->>'message'
        or q.alternate is distinct from payload->>'alternate' then
        raise sqlstate 'PT409' using message='Draft changed. Check your previous inquiry.';
      end if;
    else
      perform atithi_private.notify_hotel(hotel,'New inquiry',q.id,null,null,'team');
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation in ('answer','resolve_question') and hotel is not null then
    select * into q from atithi_private.questions where id=target and property_id=hotel for update;
    if not found then raise sqlstate 'PT404' using message='Inquiry unavailable.'; end if;
    if operation='answer' then
      if q.replied_by=caller_id and q.reply=payload->>'message' then return jsonb_build_object('id',q.id); end if;
      if q.resolved_at is not null or q.reply is not null then
        raise sqlstate 'PT409' using message='Already answered or resolved. Review latest inquiry.';
      end if;
      update atithi_private.questions set reply=payload->>'message',replied_at=clock_timestamp(),replied_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Hotel replied',q.id,null,q.guest,null);
    elsif q.resolved_at is null then
      update atithi_private.questions set resolved_at=clock_timestamp(),resolved_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Inquiry resolved',q.id,null,q.guest,null);
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation='open_alert' then
    update atithi_private.alerts set read_at=coalesce(read_at,clock_timestamp()) where id=target and recipient=caller_id and
      ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
        (audience='manager' and staff in ('manager','owner')))));
    if not found then raise sqlstate 'PT404' using message='Notification unavailable.'; end if;
    return jsonb_build_object('id',target);
  elsif operation not in ('questions','unread','history','badge') then
    raise sqlstate 'PT400' using message='Invalid inbox action.';
  end if;
  select count(*) into unread from atithi_private.alerts where recipient=caller_id and read_at is null and
    ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
      (audience='manager' and staff in ('manager','owner')))));
  if operation='questions' then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select i.id,p.name,i.booking,i.sender,i.alternate,i.message,i.reply,i.created_at,i.replied_at,i.resolved_at
      from atithi_private.questions i join atithi_private.properties p on p.id=i.property_id
      where ((hotel is null and i.guest=caller_id) or i.property_id=hotel) and (target is null or i.id=target)
      order by i.created_at desc,i.id limit page_size+1 offset page_no*page_size
    ) t;
  elsif operation in ('unread','history') then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select a.id,p.name,a.kind,a.booking,a.question,a.deadline,a.created_at,a.delivery
      from atithi_private.alerts a join atithi_private.properties p on p.id=a.property_id
      where a.recipient=caller_id and (a.read_at is null)=(operation='unread') and
        ((hotel is null and a.audience='guest') or (a.property_id=hotel and (a.audience='team' or
          (a.audience='manager' and staff in ('manager','owner')))))
      order by a.created_at desc,a.id limit page_size+1 offset page_no*page_size
    ) t;
  end if;
  return jsonb_build_object('name',title,'unread',unread,'more',coalesce(jsonb_array_length(items)>page_size,false),
    'items',coalesce(items-page_size,'[]'));
end;
$$;
revoke all on function public.atithi_messages(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_messages(uuid,text,jsonb) to service_role;
