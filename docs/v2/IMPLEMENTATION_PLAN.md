# Marketplace delivery plan

Proceed in numerical order. Each phase depends on the reviewed previous deliverable and separate user authorization. A phase folder is a planning record, never proof of completion. During the transition keep incomplete marketplace paths out of public use. Stage registration with minimal room capture in 04, full inventory editing in 06 and real statistics in 14. Do not show invented counts.

| Phase | Deliverable | Review exercise |
|---|---|---|
| [00 · Documentation and continuity](phases/00-documentation/PLAN.md) | Capture V2 scope, phase gates and handover without runtime changes. | Resume from the handover and identify the approval boundary. |
| [01 · Design and user flows](USER_FLOWS.md) | Review desktop and mobile mockups for search, hotel, checkout, onboarding, My hotels, dashboard and calendar. | Trace a five-adult booking and a receptionist check-in through mockups. |
| [02 · Property isolation and migration](phases/02-database/PLAN.md) | Backfill Moi Achhin, introduce property keys and prove V1 preservation on a disposable copy. | Compare IDs, counts, amounts, statuses and linked records before and after migration. |
| [03 · Identity and team](phases/03-memberships/PLAN.md) | Support verified invitations, per-property roles, switching and revocation. | Use one identity as owner at A, manager at B and guest elsewhere. |
| [04 · Hotel registration](phases/04-registration/PLAN.md) | Save drafts, publish immediately with defaults, pause and resume eligible properties. | Skip optional sections and publish an otherwise complete hotel. |
| [05 · My hotels and property dashboard](phases/05-workspace/PLAN.md) | Deliver two screens, state-specific actions and completion checklist using available data only. | Open one of two hotels and earn each optional milestone once. |
| [06 · Room and meal inventory](phases/06-inventory/PLAN.md) | Manage types, numbered units, photos, bulk creation, meals and independent inline edits. | Add two units of one type and save a meal while a room draft stays open. |
| [07 · Rates and room matching](phases/07-availability/PLAN.md) | Compute nightly overrides, closures, maintenance and exact room combinations. | Find the cheapest valid two-room offer for five adults across all nights. |
| [08 · Destination search](phases/08-marketplace/PLAN.md) | Offer India autocomplete, filters, sorting and one result per matching property. | Reload a filtered search and verify full-stay totals and destination. |
| [09 · Hotel details and meals](phases/09-selection/PLAN.md) | Display galleries, room comparisons, guest allocation and dated meals per room. | Change a 3+2 split to a valid 4+1 and clear one dinner date. |
| [10 · Quotes, holds and My bookings](phases/10-reservations/PLAN.md) | Create atomic multi-room holds with snapshots and one filterable booking list. | Retry the same submission and recover the original reference and deadline. |
| [11 · Advances and decisions](phases/11-payments/PLAN.md) | Implement test orders, verified capture, hotel decisions, cancellation and refunds. | Exercise instant, manual and zero-advance paths with one ledger per hotel. |
| [12 · Front desk and guest stays](phases/12-front-desk/PLAN.md) | Record offline bookings, room-specific arrivals, departures and settlements. | Check one room in and out of a two-room stay and verify actual headcount. |
| [13 · Occupancy calendar](phases/13-calendar/PLAN.md) | Deliver room timeline, booking drawer, blocks, reassignment and mobile day list. | Move a confirmed allocation to a free compatible room and inspect both rows. |
| [14 · Operational metrics](phases/14-dashboards/PLAN.md) | Populate both screens with live metrics, forecasts and filtered drill-downs. | Compare current guests, tomorrow's arrivals and seven-day totals against fixtures. |
| [15 · Inquiries and notifications](phases/15-communications/PLAN.md) | Scope inquiries, unread counts, booking alerts and test email to recipients. | Reply once, resolve and open a notification from the correct property. |
| [16 · Reports and platform operations](phases/16-reports/PLAN.md) | Deliver financial and occupancy reports, exports and audited platform controls. | Reconcile one hotel's ledger and CSV with known bookings and refunds. |
| [17 · Integration and release review](phases/17-release/PLAN.md) | Verify all journeys, migration rehearsal, accessibility and recovery on dedicated test infrastructure. | Complete guest search through departure and reconcile dashboard and ledger. |
| [18 · Exclusive accounts and role-specific homepages (complete locally)](phases/18-role-accounts/REVIEW.md) | Exclusive guest/owner/staff identity, transactional membership lifecycle, invitation notifications, protected role enforcement and owner/staff homepages. Coordinated release checklist remains. | Verify owner onboarding, staff acceptance and revocation, booking preservation, cross-hotel isolation and portfolio metrics. |

For each phase maintain all six linked records in its plan. Document failures and retest changes in the same phase. Finish with [gate checks](TEST_PLAN.md), [progress](PROGRESS.md) and [handover](HANDOVER.md). Phase 17 does not authorize live payments or production deployment.
