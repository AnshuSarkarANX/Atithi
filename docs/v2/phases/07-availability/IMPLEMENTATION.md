# Phase 07 · Rates and room matching · implementation

17 December 2026 · Phase 06 accepted. Phase 07 requested.

- Added Rates and availability to published and paused hotel dashboards for owners and managers. Use /partner/:propertyId/rates to preview a stay, apply type-level prices or sales closures, block one physical unit for maintenance, and review or remove rules.
- The property-rates Edge Function validates session, dates, type or unit, decimal amounts and party composition. The service-only RPC verifies current hotel membership. A paused listing can be managed but returns no offer.
- PostgreSQL uses half-open IST date ranges. A price replaces the base for overlapping nights only. A closure suppresses sales without changing existing reservations. Physical maintenance shares an exclusion constraint with live booking allocations. Existing V1 bookings are backfilled. Status, date and expiry changes synchronize through a trigger.
- Updated legacy availability, quote and hold calculations to use the same room totals. The guest interface shows the total instead of multiplying a base price across dates with overrides. Existing snapshots and replay stay intact.
- The shared server matcher uses dynamic programming over distinct full-stay candidates. Automatic allocation tracks exact count and capacity up to party size. Prescribed groups and units sort by size to test feasible pairings. Price wins, then least spare capacity, then stable type and unit identifiers. Deposit rounds per room using fixed-point arithmetic. Child ages remain attached to specified groups. Results omit unit IDs and return an alternative count separately when feasible.
- Preview checks availability only. Multi-room holds and meal pricing remain later work. Phase 08 will connect public destination search. This phase adds no public search endpoint.
- No hosted changes. Deploy the migration before property-rates and the client. Retain database rules and conflict checks during client rollback. Use a corrective forward migration for database changes.
