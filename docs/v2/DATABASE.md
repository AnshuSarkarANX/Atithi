# Proposed data model and migration

Phase 18 navigation revision adds [account notifications](../../supabase/migrations/20261221000700_account_notifications.sql). The service-only RPC combines existing marketplace alerts and eligible guest invitations, filters by canonical role, active membership, designation and verified recipient, and supports read/unread/all pagination and authorized read marking. Apply migration and redeploy communications before updated frontend.

Phase 18.9–18.12 adds [portfolio occupancy](../../supabase/migrations/20261221000600_portfolio_occupancy.sql). Daily room-night history uses actual recorded overnight stays with historical capacity approximation and bounded observation coverage. Portfolio performs weighted daily aggregation over verified owner properties. Operational guest capacity respects room-type max-total policy and room maintenance. Owner-only portfolio endpoint and scoped selected-hotel history preserve property isolation.

Phase 18.6 adds [staff invitation notifications](../../supabase/migrations/20261221000500_staff_invitation_notifications.sql). Invitations now carry created/read timestamps, are included in verified guest notification pages and badge, and expose recipient-scoped read-only preview. Acceptance checks active booking acknowledgement under the account lock. The shared private active stay query serves both preview and staff account projection.

Phase 18.5 adds [guest role guards](../../supabase/migrations/20261221000400_guest_role_guards.sql). Both booking generations, personal payment actions and guest inquiries enforce the canonical guest role, using existing account transaction lock for writes. Staff-only active stay summary scopes by verified caller and returns minimal read-only fields. Independently authorized provider reconciliation and scoped hotel actions remain available.

Phase 18.4 adds [atomic account transitions](../../supabase/migrations/20261221000300_atomic_account_transitions.sql). Registration creation and staff team role-changing actions serialize by affected account UUID before hotel locking and resolve canonical authority in the transaction. First draft creates owner membership, only guest can accept staff invitation, and removal immediately derives guest while retaining history. Known non-guest recipients and stale/suspended inviters are rejected. Existing RPC and Edge contracts retained. Apply only in coordinated release.

Phase 18.3 adds [canonical account roles](../../supabase/migrations/20261221000200_canonical_account_roles.sql). `atithi_marketplace_account_profile(caller_id)` resolves verified active marketplace role and returns role, assigned hotel, designation and explicit legacy owner permission. Guest is default for eligible accounts without active membership, including legacy staff-only allow-list entries. Mixed roles and duplicate verified email are rejected. Legacy RPCs use a separate private verified legacy owner predicate to preserve property access boundaries. Atomic transitions implemented in 18.4; booking guards remain 18.5. Apply only in coordinated cutover.

Phase 18.2 adds [membership lifecycle](../../supabase/migrations/20261221000100_membership_lifecycle.sql) after meal policies. Existing memberships receive interval UUIDs, active/removed status and audited or estimated join dates. Partial indexes constrain each active property/user pair and one active staff hotel. Multiple owner holdings remain valid. Removed rows remain in history while authorization uses the active view. Run [preflight](phases/18-role-accounts/PREFLIGHT.sql) before migration and resolve conflicting effective roles, stored multi-staff assignments and duplicate verified emails. This is a coordinated cutover with 18.3–18.6; do not deploy this step independently. See [release checklist](phases/18-role-accounts/HOW_TO_TEST.md).

Phase 17 meal revision adds [hotel child meal policies](../../supabase/migrations/20261220000100_meal_policies.sql). Authorized owners and managers can set free-through age, adult-rate age and the percentage between those ages. Null defaults to standard per-serving pricing for existing hotels. A configured policy enforces full room guest servings and exact age-based quotes. Apply after child room policies and redeploy hotel-selection and property-inventory. Shared guest flows also use the updated Edge handlers.

Phase 17 search revision adds [child policies](../../supabase/migrations/20261218000200_child_policies.sql) to room types with constrained age boundaries, classified occupancy limits and exact nightly supplements. Apply after operations and redeploy marketplace, hotel-selection, reservations, property-rates and property-inventory before releasing the new frontend. Authorized inventory edits configure policies. Existing types have a null policy and retain their original rate and capacity.

The table below describes the target model. Phase 02 implements only the [property foundation migration](../../supabase/migrations/20261217000100_property_foundation.sql). It has been rehearsed locally, not pushed to the linked project.

## Phase 02 compatibility boundary

- Private properties hold slug, name, locality, state and status. Moi Achhin is the published legacy property. V1 writes default to its fixed ID. Existing RPCs restrict customer and owner operations to that property. The foundation diagnostic uses a new service-only aggregate RPC.
- Phase 02 captured verified allow-listed owners at migration time only. Existing role resolution remains authoritative for V1. See Phase 03 below for reconciliation.
- Legacy types group units sharing category, capacity and nightly rate. Category remains the source of advance policy. A trigger finds or creates matching types for V1 writes. Phase 06 must introduce user-managed type identity before selling distinct products with identical terms. Old unused types are retained.
- Every existing or newly inserted V1 booking has one private booking_rooms row. The original booking still holds dates, eligibility, historical rates, JSON selections and conflict constraints. Replace this temporary one-to-one mapping and parent exclusion together before allowing multiple units or maintenance in the allocation engine.
- Property identifiers and composite references partition settings, categories, types, rooms, meals, bookings, inquiries and notifications. Room and meal codes and category names are unique per property. The browser has no table access.

## Phase 03 team access

[Team migration](../../supabase/migrations/20261217000200_property_team.sql) reconciles legacy owner rows at cutover. Use the private active_memberships view for ongoing authorization. It derives Moi Achhin owners from the current verified Google identity and live allow-list and requires verified identities for other property roles. Raw membership rows can contain stale imports. No blanket promotion of V1 staff.

The service-only atithi_team routine receives verified caller ID, operation and payload. Read without a property returns personal hotels and matching pending invitations. Scoped reads recheck membership and expose member emails and pending invitations to owners only. Writes lock the property and restrict target IDs to that hotel. Pending invitations bind normalized email, property, inviter, role and a seven-day expiry. Acceptance requires a current owner as inviter and verified matching recipient. Completed invitations are consumed. Private team_events records actor, action, property, target IDs, role changes and timestamp.

## Target model

| Records | Ownership and constraints |
|---|---|
| locations, properties, property_photos, facilities | Stable property ID, unique slug, location reference, required profile data, lifecycle, pause reason, timings and policies |
| property_memberships, property_invitations | Unique property and user membership. Invite binds property, verified email and role. Preserve at least one owner. |
| profile_milestones | Unique property and optional section with first completion time |
| room_types, rooms, rate_overrides | Hotel-specific type, numbered unit and unique nightly override per type/date. Scope room numbers and codes to hotel. |
| meal_options, booking_meals | Hotel-specific catalogue and historical per-room, date and category quantities and prices |
| bookings, booking_rooms | One hotel per parent, source, optional linked guest for offline records, request key, status and snapshots. One allocation per booked unit. |
| room_blocks, inventory allocations | Enforce conflicts for reservations and maintenance in a shared allocation relation with property, physical room, active state and half-open date range. |
| guest_stays | Actual timestamps, adults and children per allocated room. One open stay per physical unit. |
| payments, refunds, provider events | Hotel and booking references, exact INR values, unique provider IDs, capture and reconciliation state |
| inquiries, notifications, delivery queue, audit events | Property, actor, recipient, event identity, read or delivery state and timestamps |

## Integrity

Use composite property and resource foreign keys to prevent cross-property relationships. Keep private tables and privileged routines inaccessible to browser roles. Enforce database exclusion on overlapping active allocations for one unit across all sources. Lock candidate rooms in consistent order, reclaim expired holds, recheck capacity and rates, then commit all allocations together. A move preserves the old room on failure. Serialize competing payment, approval and expiry transitions. Use exact decimal INR, converting only final provider amounts to integer paise.

## Migration rehearsal for Phase 02

1. Inventory V1 keys, counts, monetary checksums, role mappings, existing links and timestamps on a dedicated copy. Prepare recovery point. Never reset the hosted project.
2. Add new structures through forward migrations. Create Moi Achhin in Tenga as first property. Backfill rooms, categories, meals, settings, inquiries and notifications. Preserve existing room IDs. Split type records where historical room rates or capacity differ within a category and retain advance settings.
3. Map each legacy booking to one child allocation without changing reference, status, guest ownership, fixtures, price, expiry or menus. Preserve historical aggregate meals without inventing dates. Do not infer actual check-ins.
4. Map existing eligible verified owner access to this property only. Preserve unresolved invitations or allow-list records for review. Never promote reserved V1 staff automatically.
5. Compare before/after counts, checksums, role visibility, orphan counts, deadlines and retrieval. Run collision and isolation tests. Enforce required keys after clean backfill. Rehearse clean synthetic seed separately. Stop rollout on discrepancies and retain compatible reads until verified.

## Phase 04 registration

Apply 20261217000300_registration.sql after both preceding V2 migrations. The service-only atithi_registration RPC locks each property and checks verified owner membership and revision. New drafts create settings and membership together. Publication materializes the first room and optional dish. Private property-covers storage holds the image, with its scoped path on the hotel. Existing V1 listings keep their records and must satisfy current readiness checks after a pause. See [rehearsal](phases/04-registration/HOW_TO_TEST.md).

## Phase 05 hotel workspace

Apply 20261217000400_workspace.sql after registration. The service-only team RPC enriches authorized memberships with scheduled counts and completion records. The Edge Function exchanges private image paths for two-minute signed URLs. The registration RPC supports a single missing section per completion write. A property lock, revision and unique property/section key keep milestones durable. Existing registration keys and meal inventory are backfilled. See [verification](phases/05-workspace/HOW_TO_TEST.md).

## Phase 06 property inventory

Apply 20261217000500_property_inventory.sql after workspace. Type beds, display label and gallery paths live on room_types. The unit_floors table links by property and physical room. The existing composite type key propagates changed values to units via ON UPDATE CASCADE. Existing V1 records remain intact. The service-only atithi_property_inventory RPC checks active owner or manager membership, serializes writes per hotel, compares row versions and credits the first meal in the same transaction. Private room-photos object keys include property and type IDs. See [rehearsal](phases/06-inventory/HOW_TO_TEST.md).

## Phase 07 rates and matching

Apply 20261217000600_rates.sql after property inventory. rate_rules stores independent half-open price and closure intervals with a GiST exclusion per type and kind. room_allocations backfills live V1 reservations and shares physical room exclusion with maintenance. A trigger mirrors V1 status and date changes. Expired holds are ignored at read time and reclaimed before blocking. When implementing multi-room holds, adapt the parent trigger to allocate each booking child under the same constraint. Never expose internal stay_candidates to the browser. See [tests](phases/07-availability/TEST_CASES.md).

## Phase 08 public search

Apply 20261217000700_marketplace.sql after rates. Private destinations starts with ten editorial places. Published city, locality and hotel names augment suggestions. The service-only atithi_marketplace RPC scopes results to published listings and returns internal candidates for the Edge Function. Only the marketplace handler projects guest-facing offers. The client receives no unit IDs, private contacts or membership records. Signed listing cover URLs expire after ten minutes. See [cases](phases/08-marketplace/TEST_CASES.md).

## Phase 09 hotel selection

Apply 20261217000800_selection.sql after marketplace. The service-only atithi_hotel_selection function loads one listing, stay candidates, room details and active dishes. The hotel-selection handler exposes public information and validates estimates. Drafts remain hidden. No inventory writes. See [checks](phases/09-selection/TEST_CASES.md).

## Phase 10 checkout

Apply 20261217000900_reservations.sql after selection. Redeploy reservations together with the new client. The existing atithi-expire-holds job now cleans both generations. A private reservations parent owns the reviewed snapshot. Its room_allocations rows carry reservation_id and line_number. Rows with neither booking_id nor reservation_id represent maintenance. Keep these predicates on future rates changes.

Service-only atithi_checkout reads verified contact email, serializes retries and locks the selected property before pricing and allocation. atithi_guest_stays combines the caller's existing and marketplace stays. See [verification](phases/10-reservations/TEST_CASES.md).

## Phase 11 payments

Apply 20261217001000_payments.sql after checkout. Private reservations store unique test order, capture and refund identifiers. payment_events uses a composite property and reservation foreign key and one record per event kind per reservation. Amounts stay in INR. Public service-only atithi_payments authorizes personal and hotel actions separately. Verified provider operations are internal to the payments function.

The checkout wrapper handles zero advances transactionally. Approval deadlines replace hold expiry on allocations. Confirmation clears expiry. Terminal events release every room. Existing expire_holds covers paid approval timeouts and queues refunds. Schedule the [worker](../../supabase/payment-worker.mjs) separately. See [setup](phases/11-payments/HOW_TO_TEST.md).

## Phase 12 front desk

Apply 20261217001100_front_desk.sql after advances. Offline reservations have a source and no linked Auth guest. The shared physical exclusion still protects V1 reservations, V2 bookings and maintenance. guest_stays preserves actual dates, counts and historical assignments. A partial unique index allows only one open visit per unit. Released rooms lose their current allocation. No-show records have no arrival.

The service-only atithi_front_desk routine checks active membership and serializes writes. desk_events records staff, request, action, receipts and exception reasons. Balance equals agreed total less verified capture and offline receipts. Guests see their own outstanding amount without physical identifiers. Dashboard counts derive current presence from open visits. [Checks](phases/12-front-desk/TEST_CASES.md).

## Phase 13 room calendar

Apply 20261217001200_calendar.sql after the front desk migration. Deploy front-desk again before updating the browser. The service-only atithi_calendar RPC verifies active hotel membership. It reads up to 30 IST dates with an exclusive end, joins maintenance, type closures, reservations and recorded stays, and uses the property lock for moves. The existing exclusion constraint protects concurrent reservations. Move events use the desk request key and store both physical IDs. Prices and guest-facing room types stay fixed. [Tests](phases/13-calendar/TEST_CASES.md).

## Phase 14 dashboard

Apply 20261217001300_metrics.sql after the calendar migration. Redeploy property-team before the client. No new credentials or stored aggregates. The existing service-only atithi_team authenticates property membership through the private team routine. A new private hotel_metrics function takes hotel, IST today and optional inclusive dates. Browser roles cannot execute it. The hotel list carries summaries only. The selected published or paused property also receives daily capacity, occupancy, grouped booking rows and open V2 balances when a period is supplied.

Physical allocations provide scheduled lines and include legacy bookings. A room with an open visit contributes its actual adults and children. Released lines disappear from future counts. Past nights use guest_stays arrival and departure timestamps in IST. Maintenance reduces operational capacity. Rate closures affect saleability separately. Historical denominators use current active flags and retained maintenance records because there is no active-state history. See [review](phases/14-dashboards/REVIEW.md).

## Phase 15 inquiries, alerts and test mail

Apply 20261217001400_messages.sql after metrics. Redeploy communications. The service-only atithi_messages function checks verified_accounts on every operation. Hotel reads and replies also require an active membership. Questions link to a published hotel slug or the caller's own marketplace booking. Locks serialize replies. Composite keys keep bookings, questions and alerts within the same hotel. V1 inboxes remain intact.

Private alerts double as the delivery queue. Unique event keys include property, audience, recipient, kind and source. Booking changes and inbox inserts share a transaction. Delivery uses a separate transaction. The atithi-test-alerts job runs every minute if cron.schedule is installed. It enqueues arrival and decision reminders, skips stale reminders and revoked access, and locks up to 100 due rows with SKIP LOCKED. Each test_mail row captures one synthetic message addressed to an account UUID at example.invalid. No external provider. Run the worker manually only on a disposable database without cron. See [verification](phases/15-communications/HOW_TO_TEST.md).

## Phase 16 reports and platform operations

Apply 20261218000100_operations.sql after messages. New private tables store operator UUIDs, suspended accounts, duplicate links, payment failure attempts and audit events. The public RPCs atithi_access_enabled, atithi_operations and atithi_failed_payment grant execution only to service_role. Browser requests go through authenticated Edge Functions.

Provision operators only from a trusted database administration session. Replace the UUID below with a verified synthetic account in a disposable test environment. No operator is seeded. This grants platform controls including listing pauses and account suspension.

```sql
insert into atithi_private.operators(user_id)
select id from atithi_private.verified_accounts where id = '<verified-test-uuid>'::uuid;
```

Deploy operations. Redeploy account-profile, communications, front-desk, owner-inventory, payments, property-inventory, property-rates, property-registration, property-team and reservations. The shared verifier checks application suspension after Supabase verifies the bearer token. Until every protected function is updated, older deployments cannot enforce this check. Suspension preserves the Google identity and booking history. Public search and signed provider callbacks remain independent of account suspension.

Subscribe to payment.failed alongside payment.captured in Razorpay Test Mode. The payments function validates signatures and records failures by known order and unique payment ID. Earlier failures cannot be inferred from unpaid bookings. Retry of a failed refund preserves its provider reference and reservation key, resets worker attempts, and queues reconciliation. A known failed provider refund may still need manual review. No direct refunds from the console.

Operator writes require a reason and unique request UUID. Same-request retries serialize under an advisory transaction lock. Audit data and action commit together. Clearing platform pause leaves the listing paused until its owner successfully revalidates. Revoke operator access by removing the specific operator UUID through trusted administration. Keep the access RPC and shared verifier in place during rollback. [Checks](phases/16-reports/TEST_CASES.md).
