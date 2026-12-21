# V2 progress

Phase 18 navigation revision: unified role-specific navbar and notifications, Add hotel on My hotels, compact chart summaries, three-dot hotel actions, 60/40 desktop dashboard, neutral occupancy borders and email-only account identity. New `20261221000700_account_notifications.sql` and communications Edge deployment required before frontend release. User review and hosted deployment pending.

21 December 2026 · User-reported hosted push listed six role migrations pending and failed at the first membership lifecycle statement (SQLSTATE 25P01). Corrected atomic migration passed standalone extended-protocol execution, upgrade/rollback, all 28 SQL suites twice, 13 concurrency/recovery checks, paid journey and ESLint. User to retry linked push; no hosted migration run by the assistant. See Phase 18 release checklist.

Phase 18 · role-based accounts, invitations, membership lifecycle, role-specific homepages and occupancy portfolios. 18.1–18.12 complete locally: role flows, owner portfolio and staff dashboard with daily Chart.js occupancy, live capacity pies and navbar Add hotel. 28 disposable SQL suites twice, 13 concurrency/recovery groups and paid journey; 84 Node tests, lint/typecheck/build and 375/1280 browser verification passed. Linked read-only lint and conflict preflight passed. User-reported push listed six role migrations pending. [Final review](phases/18-role-accounts/REVIEW.md) and [release checklist](phases/18-role-accounts/HOW_TO_TEST.md) remain current. Local development complete; hosted verification pending.

Chart polish review: rounded monotone curve rendering verified on mobile/desktop with unchanged daily values. Linked read-only actual occupancy count is zero. No hosted change; coordinated release pending.

Find a Stay now shares the marketplace search styling, with the mobile filter trigger inside the search group and always-expanded desktop filters. The desktop hotel list scrolls independently of the fixed search, navigation, filters and sort controls. Chrome passed at 375×844, 919×900, 1280×900 and 1280×600. All 75 tests, lint, typecheck and build passed.

Homepage search now uses joined cream fields with icons, embedded captions and a gold frame. Desktop displays a single row and screens below 928px stack four full-width controls. 375, 919 and 1280px Chrome checks, 75 tests, lint and build passed.

App-wide padding reduced by 25% across all 15 stylesheets and the development page spacing utility. Toast close-button clearance retained. Responsive Chrome checks, 75 tests, lint and build passed.

Desktop calendar month navigation now uses a directional 320ms Motion transition with a stable footer and reduced-motion support. Desktop Chrome, 75 tests, lint and build passed.

Motion 15.0.3 and project-scoped Motion AI Kit 14.5.0 installed. Mobile calendar uses slower touch and a 680ms eased tween, including wheel bursts and reduced-motion settings. Chrome checks, 75 tests, lint and build passed. MCP connection awaits new session.

Mobile date-picker scroll advances one month per touch gesture, preloads two months ahead, and uses a thin 80% transparent scrollbar. Dates and actions stay fixed. Browser, 75 tests, lint and build passed.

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
