# Proposed data model and migration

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
