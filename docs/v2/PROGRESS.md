# V2 progress

Hotel detail tab title now matches the hotel's name. Local browser verified new-tab title and restoration when returning to search.

Phase 17 meal and guest assignment revision ready for review. Compact steppers, explicit optional meals, plan presets, grouped night toggles, and child meal pricing. 75 automated tests, 23 SQL suites twice, and four responsive browser cases passed.

Search now uses a single date-range calendar on home and results. Long occupancy summaries truncate.

Form field focus styling refined to a thin, muted green ring.

All application stylesheets now live in `src/styles`. Imports and asset references updated.

Phase 17 hotel page revision. New-tab result links, adaptive photo grid/lightbox, independent information sections, live date estimates, grouped room totals, child assignment and count errors. Homepage row and compact guest dialog verified at 375 and 1280 px. 73 Node tests passed; local release review pending.

Phase 17 search revision ready for review. Shared guest picker, destination title, mobile drawer, direct room combinations, and configurable child pricing. 72 Node tests and local Chrome passed at 375 and 1280 px. 22 disposable SQL suites passed twice, with a final shutdown stall. Linked baseline remains blocked on missing sample rooms.

Ask the hotel shows the booked hotel name. Simulated retry and inquiry submission passed at both widths. All 69 tests, typecheck, lint and build passed.

My account navbar now shows Atithi for all roles. Production build and local browser checks passed.

Phase 17 account revision. Sign out moved exclusively to My account. One personal Notifications inbox replaces legacy links. Guest and owner preview checks passed at both widths.

18 December 2026 · Phase 16 accepted. Phase 17 local checks reviewed internally. User review pending. Hosted development remains at Phase 11. Release blocked on hosted verification.

| Review record | State | Authorization |
|---|---|---|
| [00 · Documentation and continuity](phases/00-documentation/REVIEW.md) | Completed | User requested the next design deliverable. |
| [01 · Design and user flows](USER_FLOWS.md) | Accepted | User approved starting Phase 02. Original Phase 01 review absent from this checkout. See [design](../../DESIGN.md). |
| [02 · Property isolation and migration](phases/02-database/REVIEW.md) | Accepted | User requested next phase. |
| [03 · Identity and team](phases/03-memberships/REVIEW.md) | Accepted | User requested next phase. |
| [04 · Hotel registration](phases/04-registration/REVIEW.md) | Accepted | User requested Phase 05. |
| [05 · My hotels and property dashboard](phases/05-workspace/REVIEW.md) | Accepted | User requested Phase 06. |
| [06 · Room and meal inventory](phases/06-inventory/REVIEW.md) | Accepted | User requested Phase 07. |
| [07 · Rates and room matching](phases/07-availability/REVIEW.md) | Accepted | User requested Phase 08. |
| [08 · Destination search](phases/08-marketplace/REVIEW.md) | Accepted | User requested Phase 09. |
| [09 · Hotel details and meals](phases/09-selection/REVIEW.md) | Accepted | User requested Phase 10. |
| [10 · Quotes, holds and My bookings](phases/10-reservations/REVIEW.md) | Accepted | User requested Phase 11. |
| [11 · Advances and decisions](phases/11-payments/REVIEW.md) | Accepted | User requested Phase 12. |
| [12 · Front desk and guest stays](phases/12-front-desk/REVIEW.md) | Accepted | User requested Phase 13. |
| [13 · Occupancy calendar](phases/13-calendar/REVIEW.md) | Accepted | User requested Phase 14. |
| [14 · Operational metrics](phases/14-dashboards/REVIEW.md) | Accepted | User requested Phase 15. |
| [15 · Inquiries and notifications](phases/15-communications/REVIEW.md) | Accepted | User requested Phase 16. |
| [16 · Reports and platform operations](phases/16-reports/REVIEW.md) | Accepted | User requested Phase 17. |
| [17 · Integration and release review](phases/17-release/REVIEW.md) | Local review ready | Authorized 18 December 2026. Hosted changes and release pending. |

18 December 2026 · Paid booking and simulated recovery passed in disposable PostgreSQL. Calendar keyboard focus fixed and retested at 390 and 1280 px. Default linked tests still lack three rooms. Temporary fixture checks passed with rollback. [Evidence and blockers](phases/17-release/REVIEW.md).

Transition from Not started to In progress only on explicit authorization. Use Blocked for unresolved dependencies, Ready for review after recording checks, Changes requested for revisions and Accepted only on user acceptance. Keep dated decisions here and in the relevant review. [Resume instructions](HANDOVER.md).

17 December 2026 · All five linked baseline suites passed with temporary fixtures. Ran seed.sql without its final commit, wrapped each suite in a savepoint, then rolled back the outer transaction. Default linked tests still require fixtures.

17 December 2026 · Hosted rollback-only checks passed registration, workspace, property inventory, rates, marketplace, selection, checkout and room journey. Paid scenarios used simulated capture records. Temporary inventory removed by rollback. Phase 12 online check-in and settlement passed locally. No provider charges, refunds or scheduler changes.
