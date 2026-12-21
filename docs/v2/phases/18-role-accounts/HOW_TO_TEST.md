# Phase 18 · Manual verification

18.1 audit and preflight reproduction from repository root. Read [AUTHORIZATION_AUDIT.md](AUTHORIZATION_AUDIT.md) and check the SQL source references. Run against a fresh disposable cluster using the existing embedded-postgres dependency directory (example from earlier phases):

```powershell
node docs/v2/phases/18-role-accounts/PREFLIGHT_REHEARSAL.mjs 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55570
```

Expect `Preflight replay and synthetic conflict counts passed (21 aggregate checks).` Step 18.2 adds stored staff collision count, and the rehearsal is pinned to the schema before lifecycle migration. Choose an unused port; if the dependency directory does not exist, install embedded-postgres into a disposable directory as documented in Phase 17. The rehearsal inserts synthetic rows only in its temporary database, replays pre-migration schema, runs the read-only preflight, validates counts and stops the cluster. If Windows cleanup stalls after the success message, verify the chosen port has no listener before interrupting the runner; see [ERROR_HANDLING.md](ERROR_HANDLING.md). [PREFLIGHT.sql](PREFLIGHT.sql) is also suitable for an explicitly authorized database operator to run separately on an existing target at Phase 03 or later before lifecycle migration. Do not apply the migration against unresolved collision counts. No hosted preflight performed here.

18.2 migration and regression reproduction:

```powershell
npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55573
npm.cmd test
npm.cmd run lint
```

Expected lifecycle conflict/backfill preservation, 24 SQL suites on upgrade and clean replay, seed replay, concurrent staff assignment, operational concurrency and paid journey assertions, final exit 0. `membership_lifecycle.sql` tests acceptance, second hotel rejection with invitation retained, soft removal, same-property rejoin with separate UUID, designation changes preserving history and unverified access denial. Existing mixed-role transition test will be updated at 18.4. Full phase gate and hosted release remain pending.

Implementation-specific checks pending. Use a disposable project with synthetic guest, owner of two hotels, manager, receptionist and separate guest with active booking. Follow step-specific test cases in [TEST_CASES.md](TEST_CASES.md). Record exact commands and fixture setup as each step is implemented.

Final review: open homepage signed out, sign in as guest, follow List your property through Google callback and create a first hotel; open owner homepage and View hotel. Invite a new guest and an existing guest, open notification preview, accept with active-booking warning and verify staff homepage and account read-only booking. Remove staff in owner tab and verify next staff request fails and guest layout returns. Try direct forbidden routes and API calls. Compare portfolio metrics with synthetic room-night and arrival counts. Repeat at 375px and 1280px. Run phase gates and document blockers before approval.

## Step 18.3 reproduction

```powershell
npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55575
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

Check `canonical_roles.sql` and `identity.sql` for synthetic verified identity fixtures, active roles, assignment and legacy RPC isolation. With a disposable backend or mocked Auth and account-profile, open /account at 375 and 1280px for guest, ordinary owner, verified legacy owner and active staff. Only verified legacy owner should see the legacy owner workspace. Ordinary owner opening /account/inventory or /account/owner-inquiries should see the hotel-specific denial. Malformed role payload should render account retry without privileged controls. Confirm ordinary owner/staff lack the guest booking link. Browser verification used simulated Auth and API responses with no hosted data or credentials.

Observed Windows EBUSY directory cleanup after all assertions; the test runner exited 1. See [ERROR_HANDLING.md](ERROR_HANDLING.md).

## Step 18.4 reproduction

```powershell
npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55577
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

Expected: `account_transitions.sql` passes on upgrade and clean replay; output includes `Atomic account two accepts passed`, `Atomic account create versus accept passed`, and `Atomic account owner draft first passed`; final exit 0. Existing registration and membership suites cover draft retry, wrong recipient, expiry, cancellation, designation change and history. In disposable development, invite an unseen address, then sign that account in as a verified guest. Use team accept and profile RPC via their authenticated Edge endpoints. An attempted staff-created draft must fail. Remove staff as scoped owner, refresh profile (guest), then save first draft and verify role owner. Accept an earlier pending invitation as owner to confirm PT409. No hosted credentials or real guest data needed.

18.5 reproduction: `npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55579`, `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run typecheck`. Expect `guest_roles.sql passed` on both replay paths. In disposable development, open /reservations?view=staff-active with a staff session, confirm only own eligible bookings appear, and verify guest/owner cannot access projection. Try personal quote/hold/order as owner/staff (403). Existing payment webhook/worker reconciliation and hotel operations remain authorized through existing service/scoped checks.

18.6–18.8 reproduction: `npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55580`, `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`. In disposable development create an owner listing, invite an unregistered guest email (designation), then sign up as that guest. Check Notifications badge and Open invitation; confirm read-only details. With active stay, check warning and enable Accept by acknowledging. Accept and confirm direct assigned hotel dashboard, personal read-only booking in My Account and no guest search or other hotel routes. Remove staff from owner team and confirm next server request denied, then refocus/allow 15s profile refresh to restore guest home. Check owner homepage and registration login return path at 375/1280. Actual Google provider and hosted flow verification remain release-stage checks.

## Final local and coordinated release checklist

From repository root, local disposable regression:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd run db:test -- --disposable 'C:\Users\User\AppData\Local\Temp\atithi-phase5-pg' 55584
```

Local review: sign in as owner of multiple properties. Homepage displays three compact hotel previews and weighted daily occupancy. Each chart line uses current occupancy color, not historical color. Switch 6 months and 1 year, inspect an exact day and open Daily figures. Click View all and View hotel. Add hotel appears on My hotels. The navbar contains My hotels, Notifications and My account. Staff opens their one assigned dashboard with live guest and room capacity pies and daily history. Verify guest uses marketplace, invite/accept acknowledgement, staff removal restores guest, and old booking remains. Test at 375 and 1280px.

Read-only linked review completed 21 December 2026. Last applied migration `20261218000200`; pending (in order):

1. `20261220000100_meal_policies.sql`
2. `20261221000100_membership_lifecycle.sql`
3. `20261221000200_canonical_account_roles.sql`
4. `20261221000300_atomic_account_transitions.sql`
5. `20261221000400_guest_role_guards.sql`
6. `20261221000500_staff_invitation_notifications.sql`
7. `20261221000600_portfolio_occupancy.sql`
8. `20261221000700_account_notifications.sql` (navigation revision)

Before authorized cutover, rerun both membership and invitation portions of [PREFLIGHT.sql](PREFLIGHT.sql) and review a dry run. CLI reports last result set when both queries are in one file; run the two selects separately inside read-only transactions for complete results. No conflicts observed in current read-only check. After user release approval, apply all pending migrations in order and redeploy current Edge bundle and frontend together. Commands below are for the user or separately authorized deployment:

```powershell
npx.cmd supabase migration list --linked
npx.cmd supabase db push --linked --dry-run
# Only after approving the coordinated release:
npx.cmd supabase db push --linked
$functions = @('account-profile','availability','communications','foundation-status','front-desk','hotel-selection','marketplace','operations','owner-inventory','payments','property-inventory','property-rates','property-registration','property-team','reservations')
foreach ($function in $functions) {
  npx.cmd supabase functions deploy $function
  if ($LASTEXITCODE -ne 0) { throw "Function deployment failed: $function" }
}
npx.cmd supabase migration list --linked
npm.cmd run db:lint
```

Deploy current frontend to Vercel using production environment pointing at the same Supabase project. Confirm OAuth Site URL and allowed callback include the Vercel origin /account, use Google test accounts for each role, verify hosted search/registration/notification/room selection, storage signed previews, staff revocation and portfolio numbers. Test Razorpay only in Test Mode and leave refund worker deferred unless separately approved. Production dependency audit reported high React Router advisories; review/resolve before production release. Do not apply only a subset of role migrations or ship frontend alone. Deployment, provider end-to-end verification and user acceptance remain pending.

Chart polish: inspect curved line at 375/1280px, confirm exact daily figures via Daily figures and leave missing points blank. Use explicitly synthetic test data in disposable development. Linked aggregate check found no actual check-in history on 21 December 2026.


21 December 2026 · User push output listed six role migrations pending and stopped at statement 0 of 20261221000100. Meal policy is absent from the pending list. Corrected migration passes standalone extended-protocol execution and full disposable regression on port 55585. Retry with `npx.cmd supabase db push --linked --dry-run`, then `npx.cmd supabase db push --linked`. Continue the coordinated release checklist on success.


Navigation revision: apply `20261221000700_account_notifications.sql` and redeploy `communications`, then deploy frontend. Owner navbar has exactly My hotels, Notifications and My account. My hotels contains Add hotel and each hotel action menu, occupancy trend and room capacity chart. Check 375px and 1280px including staff dashboard 60/40 layout and menus, neutral borders, guest navbar and absent role label. Notifications defaults to All with Unread and Read filters. Check owner notices across two hotels, staff designation scope, guest invitations and booking links, marking read, and denial after removal.
