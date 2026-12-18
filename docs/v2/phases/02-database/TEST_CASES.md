# Phase 02 · Test evidence

17 December 2026 · Final standalone PostgreSQL 19.0 run exited 0. All cases below passed.

| Case | Expected and observed |
|---|---|
| 02-01 Preservation | Every original field compared equal as sorted JSONB text before and after, excluding only new ownership and type columns. Counts below. |
| 02-02 Inconsistent upgrade | Replaced a seeded category reference with an unknown ID inside a savepoint. Composite FK rejected it. Rollback removed new schema and restored original records. |
| 02-03 Owner import | One verified owner imported. Verified staff and unmatched address retained only in V1 allow-list. |
| 02-04 Historical bookings | Three matching allocations, original fixture statuses and exact held quote, request ID and expiry recovered. Inquiry remained readable. |
| 02-05 Unit grouping | Three original rate/capacity combinations distinct. Two matching units shared a type until capacity changed. |
| 02-06 Hotel boundaries | Same room code, category name and meal code accepted at second property. Foreign type, booking room and inquiry relationships rejected. |
| 02-07 V1 access | No second-hotel results in availability, inventory, aggregate counts, bookings, inquiries, unread counts or pages. Foreign edits, quote and resolution rejected. |
| 02-08 Dependent records | Second-hotel booking created its own allocation and confirmation notification under the correct property. |
| 02-09 Privileges | No direct browser privileges on private tables or diagnostic RPC. RLS enabled on new tables. |
| 02-10 Replay | Clean migration, double seed and six SQL suites passed. Same six suites also passed in the upgrade transaction. |

Original counts were 3 rooms, 4 meals, 3 bookings, 1 settings row, 1 category, 1 inquiry, 1 notification, 3 profiles and 3 allow-list entries. Exact equality includes original IDs, monetary columns, snapshots and timestamps. These are synthetic records, not counts from a hosted export.

[Reproduction](HOW_TO_TEST.md) · [Review](REVIEW.md)
