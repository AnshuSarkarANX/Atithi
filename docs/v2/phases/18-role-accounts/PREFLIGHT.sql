-- Phase 18.1 read-only shape and conflict counts. Needs Phase 03+ identity/team schema.
-- Run as a database operator in an approved disposable or explicitly authorized environment.
-- No guest/account IDs, emails or secrets in output; no writes.
begin transaction read only;

with verified as (
  select id, email from atithi_private.verified_accounts
), membership_summary as (
  select v.id, v.email,
    count(distinct m.property_id) filter (where m.role = 'owner') as owner_hotels,
    count(distinct m.property_id) filter (where m.role in ('manager','receptionist')) as staff_hotels,
    a.role as legacy_role
  from verified v
  left join atithi_private.active_memberships m on m.user_id = v.id
  left join atithi_private.role_allowlist a on a.email = v.email
  group by v.id, v.email, a.role
), duplicate_emails as (
  select email from verified group by email having count(distinct id) > 1
)
select 'verified_accounts' as check_name, count(*)::bigint as affected from verified
union all select 'guest_by_membership', count(*) from membership_summary where owner_hotels = 0 and staff_hotels = 0
union all select 'owner_only', count(*) from membership_summary where owner_hotels > 0 and staff_hotels = 0
union all select 'single_staff_only', count(*) from membership_summary where owner_hotels = 0 and staff_hotels = 1
union all select 'mixed_owner_and_staff', count(*) from membership_summary where owner_hotels > 0 and staff_hotels > 0
union all select 'multiple_staff_hotels', count(*) from membership_summary where staff_hotels > 1
union all select 'multiple_stored_staff_assignments', count(*) from (
  select user_id from atithi_private.property_memberships where role in ('manager','receptionist')
    group by user_id having count(*)>1
) multiple_stored_staff
union all select 'duplicate_verified_email_groups', count(*) from duplicate_emails
union all select 'legacy_staff_without_active_staff_hotel', count(*) from membership_summary where legacy_role = 'staff' and staff_hotels = 0
union all select 'legacy_staff_with_owner_hotel', count(*) from membership_summary where legacy_role = 'staff' and owner_hotels > 0
union all select 'duplicate_active_property_user_pairs', count(*) from (
  select property_id, user_id from atithi_private.active_memberships group by property_id, user_id having count(*) > 1
) duplicates
union all select 'stored_memberships_without_verified_identity', count(*) from atithi_private.property_memberships m
  where not exists (select 1 from verified v where v.id = m.user_id)
union all select 'stale_legacy_owner_snapshots', count(*) from atithi_private.property_memberships m
  where m.property_id = atithi_private.legacy_property() and m.role = 'owner'
    and not exists (select 1 from atithi_private.legacy_owners o where o.user_id=m.user_id)
union all select 'legacy_allowlist_without_verified_account', count(*) from atithi_private.role_allowlist a
  where not exists (select 1 from verified v where v.email=a.email);

with active_invites as (
  select i.* from atithi_private.property_invitations i where i.expires_at > statement_timestamp()
), candidates as (
  select i.*, v.id as recipient_id,
    exists (select 1 from atithi_private.active_memberships m where m.user_id=v.id and m.role='owner') as recipient_owner,
    exists (select 1 from atithi_private.active_memberships m where m.user_id=v.id and m.role in ('manager','receptionist')) as recipient_staff,
    exists (select 1 from atithi_private.active_memberships m where m.user_id=i.invited_by and m.property_id=i.property_id and m.role='owner') as inviter_current_owner
  from active_invites i left join atithi_private.verified_accounts v on v.email=i.email
)
select 'unexpired_invitations' as check_name, count(distinct id)::bigint as affected from candidates
union all select 'recipient_no_verified_account', count(distinct id) from candidates where recipient_id is null
union all select 'recipient_already_owner', count(distinct id) from candidates where recipient_owner
union all select 'recipient_already_staff', count(distinct id) from candidates where recipient_staff
union all select 'inviter_no_longer_owner', count(distinct id) from candidates where not inviter_current_owner
union all select 'expired_invitation_rows', count(*) from atithi_private.property_invitations where expires_at <= statement_timestamp()
union all select 'emails_with_multiple_live_invites', count(*) from (
  select email from active_invites group by email having count(distinct property_id)>1
) multiple_invites;

rollback;
