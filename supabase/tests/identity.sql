begin;

do $identity$
declare
  subject uuid := gen_random_uuid();
  test_email text := subject::text || '@example.invalid';
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated'] loop
    if has_schema_privilege(client_role, 'atithi_private', 'USAGE')
      or has_function_privilege(client_role, 'public.atithi_account_profile(uuid)', 'EXECUTE') then
      raise exception 'Direct identity access granted to %', client_role;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'public.atithi_account_profile(uuid)', 'EXECUTE') then
    raise exception 'Edge Function cannot resolve a profile';
  end if;
  if exists (select id from auth.users except select user_id from atithi_private.profiles) then
    raise exception 'An existing Auth user is missing a profile';
  end if;

  insert into auth.users (id, email, raw_user_meta_data)
  values (subject, test_email, '{"role":"owner","email_verified":true}');
  begin
    perform public.atithi_account_profile(subject);
    raise exception 'Unverified new account received profile';
  exception when sqlstate 'PT403' then null; end;
  insert into atithi_private.role_allowlist values (test_email, 'owner');
  insert into auth.identities (user_id, provider_id, provider, identity_data)
  values (subject, subject::text, 'google', jsonb_build_object(
    'sub', subject, 'email', upper(test_email), 'email_verified', true
  ));
  begin
    perform public.atithi_account_profile(subject);
    raise exception 'Unconfirmed Auth email matched the allow-list';
  exception when sqlstate 'PT403' then null; end;
  update auth.users set email_confirmed_at = now() where id = subject;
  if (select role from public.atithi_account_profile(subject)) is distinct from 'owner' then
    raise exception 'Verified Google email did not match the owner entry';
  end if;
  update atithi_private.role_allowlist set role = 'staff' where email = test_email;
  if (select role from public.atithi_account_profile(subject)) is distinct from 'guest' then
    raise exception 'Unassigned legacy staff received a marketplace staff role';
  end if;
  update auth.identities set identity_data = identity_data || '{"email_verified":false}'::jsonb
  where user_id = subject;
  begin
    perform public.atithi_account_profile(subject);
    raise exception 'Unverified Google identity received a profile';
  exception when sqlstate 'PT403' then null; end;
  update auth.identities set identity_data = identity_data ||
    '{"email_verified":true,"email":"other@example.invalid"}'::jsonb where user_id = subject;
  begin
    perform public.atithi_account_profile(subject);
    raise exception 'Mismatched Google email received a profile';
  exception when sqlstate 'PT403' then null; end;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', test_email)
  where user_id = subject;
  delete from atithi_private.role_allowlist where email = test_email;
  if (select role from public.atithi_account_profile(subject)) is distinct from 'guest' then
    raise exception 'Removing the allow-list entry did not restore guest access';
  end if;
end;
$identity$;
rollback;
