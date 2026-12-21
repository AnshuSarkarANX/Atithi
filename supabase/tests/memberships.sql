begin;
do $$
declare
  a uuid := atithi_private.legacy_property();
  b uuid := gen_random_uuid();
  person uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  addr text := person::text||'@example.invalid';
  req jsonb := jsonb_build_object('property_id',b);
  invite jsonb := req || jsonb_build_object('email',upper(addr),'role','manager');
  member jsonb := req || jsonb_build_object('member_id',person);
  decision jsonb;
  data jsonb;
begin
  if has_function_privilege('authenticated','public.atithi_team(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.atithi_team(uuid,text,jsonb)','execute')
    or not has_function_privilege('service_role','public.atithi_team(uuid,text,jsonb)','execute')
    then raise exception 'Team RPC grants incorrect'; end if;
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[person,boss,stranger]) id;
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true)
      from auth.users where id in (person,boss,stranger);
  insert into atithi_private.properties(id,slug,name,locality,state) values(b,b::text,'Second hotel','Tenga','Arunachal Pradesh');
  insert into atithi_private.property_memberships(property_id,user_id,role) values(b,boss,'owner'),(a,person,'owner');
  if public.atithi_team(person,'read','{}')->'hotels'<>'[]'::jsonb then raise exception 'Stale snapshot granted access'; end if;
  insert into atithi_private.role_allowlist values(addr,'owner');
  begin
    perform public.atithi_team(person,'invite',invite);
    raise exception 'Owner in A controlled B';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_team(boss,'invite',invite||'{"role":"owner"}');
    raise exception 'Owner elevation accepted';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.atithi_team(boss,'invite',invite);
    raise exception 'Legacy owner received staff invitation';
  exception when sqlstate 'PT409' then null; end;
  delete from atithi_private.role_allowlist where email=addr;
  perform public.atithi_team(boss,'invite',invite);
  begin
    perform public.atithi_team(boss,'invite',invite);
    raise exception 'Duplicate invite';
  exception when sqlstate 'PT409' then null; end;
  data := public.atithi_team(person,'read','{}');
  if jsonb_array_length(data->'invitations')<>1 or jsonb_array_length(data->'hotels')<>0
    or public.atithi_team(stranger,'read','{}')->'invitations'<>'[]'::jsonb then raise exception 'Wrong invitations'; end if;
  decision := req || jsonb_build_object('invitation_id',data->'invitations'->0->>'id');
  begin
    perform public.atithi_team(stranger,'accept',decision);
    raise exception 'Wrong recipient';
  exception when sqlstate 'PT404' then null; end;
  insert into atithi_private.role_allowlist values(addr,'owner');
  begin
    perform public.atithi_team(person,'accept',decision);
    raise exception 'Legacy owner accepted staff invitation';
  exception when sqlstate 'PT409' then null; end;
  delete from atithi_private.role_allowlist where email=addr;
  update auth.users set email_confirmed_at=null where id=person;
  begin
    perform public.atithi_team(person,'accept',decision);
    raise exception 'Unconfirmed email';
  exception when sqlstate 'PT403' then null; end;
  update auth.users set email_confirmed_at=now() where id=person;
  perform public.atithi_team(person,'accept',decision);
  begin
    perform public.atithi_team(person,'accept',decision);
    raise exception 'Replayed acceptance';
  exception when sqlstate 'PT409' then null; end;
  data := public.atithi_team(person,'read',req);
  if jsonb_array_length(data->'hotels')<>1 or data ? 'members' or data ? 'pending'
    or not (data->'hotels' @> jsonb_build_array(jsonb_build_object('id',b,'role','manager')))
    then raise exception 'Incorrect manager access'; end if;
  begin
    perform public.atithi_team(person,'revoke',member);
    raise exception 'Manager changed team';
  exception when sqlstate 'PT403' then null; end;
  begin
    perform public.atithi_team(boss,'revoke',req||jsonb_build_object('member_id',boss));
    raise exception 'Removed owner';
  exception when sqlstate 'PT404' then null; end;
  perform public.atithi_team(boss,'change_role',member||'{"role":"receptionist"}');
  if not (public.atithi_team(person,'read',req)->'hotels' @> '[{"role":"receptionist"}]') then
    raise exception 'Role change delayed'; end if;
  perform public.atithi_team(boss,'revoke',member);
  begin
    perform public.atithi_team(person,'read',req);
    raise exception 'Revoked member retained access';
  exception when sqlstate 'PT403' then null; end;
  if public.atithi_team(person,'read','{}')->'hotels'<>'[]'::jsonb then raise exception 'Revoked staff did not return to guest'; end if;
  delete from atithi_private.role_allowlist where email=addr;
  if public.atithi_team(person,'read','{}')->'hotels'<>'[]'::jsonb then raise exception 'Legacy revocation ignored'; end if;
  perform public.atithi_team(boss,'invite',invite);
  update atithi_private.property_invitations set expires_at=now()-interval '1 second' where property_id=b;
  if public.atithi_team(person,'read','{}')->'invitations'<>'[]'::jsonb then raise exception 'Expired invite visible'; end if;
  perform public.atithi_team(boss,'invite',invite);
  decision := req || jsonb_build_object('invitation_id',public.atithi_team(person,'read','{}')->'invitations'->0->>'id');
  perform public.atithi_team(person,'decline',decision);
  perform public.atithi_team(boss,'invite',invite);
  perform public.atithi_team(boss,'cancel',req || jsonb_build_object('invitation_id',public.atithi_team(boss,'read',req)->'pending'->0->>'id'));
  if (select count(*) from atithi_private.team_events where property_id=b)<>9
    or exists(select from atithi_private.property_invitations where property_id=b)
    then raise exception 'Wrong audit trail or lingering invitations'; end if;
end;
$$;
rollback;
