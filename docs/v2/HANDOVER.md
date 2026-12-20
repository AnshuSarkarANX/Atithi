# Session handover · 18 December 2026

Hotel detail tabs now use the loaded hotel's name as the document title.

Phase 17 meal and guest assignment revision ready for review. Apply 20261220000100_meal_policies.sql after 20261218000200_child_policies.sql if pending, then redeploy hotel-selection and property-inventory with the current Edge bundle. Hotel owner can configure meal age bands in Rooms and meals. Unconfigured hotels retain standard per-serving rates. Local migration and selection checks passed. User acceptance and hosted deployment pending.

Hosted search diagnosis. Linked dry run reports only child-policy migration 20261218000200 pending. Public marketplace returns 400 for children_ages JSON and 200 for legacy ages CSV on the same search. Local parser accepts both. Apply the pending migration and redeploy marketplace, hotel-selection, reservations, property-rates and property-inventory before releasing the new search client.

Shared date range search picker added. Current dates commit only on Done. Long occupancy summaries use ellipsis with accessible full details. No backend changes in this revision.

Form focus ring is defined centrally in `src/styles/index.css`; guest and team selectors delegate field focus to it.

Stylesheets consolidated under `src/styles`. Use this directory for subsequent CSS changes.

Phase 17 hotel page revision ready for review. New lightbox dependency locked in package-lock.json. Deploy updated frontend and hotel-selection, marketplace, reservations and property-rates handlers with their shared validation after required prior migrations. Browser checks passed for new tab, gallery, assignment and live date price at 375 and 1280 px. No schema migration in this revision. Hosted deployment pending.

Phase 17 search revision ready for review. Apply migration 20261218000200 after operations and redeploy marketplace, hotel-selection, reservations, property-rates and property-inventory before Vercel deployment. Child pricing is optional per room type. Local tests passed and 375/1280 px browser evidence verified. Linked db:test still misses baseline fixtures. Hosted deployment and user acceptance pending.

Ask the hotel heading uses the booked hotel name. Local verification complete. No hosted changes.

My account navbar branding updated to Atithi. Verified locally on mobile and desktop. Deployment pending.

Phase 17 account revision ready for review. Sign out only on My account. Old notification URLs redirect to marketplace alerts. No data migration or deployment. Account checks passed with simulated sessions.

Phase 16 accepted. [Phase 17 local review](phases/17-release/REVIEW.md) awaiting user acceptance. Release blocked. No deployment authorized. CLI and frontend targets matched. Supabase dry run confirmed five outstanding migrations.

Paid five-guest journey passed on disposable SQL with simulated Razorpay interruption, signature checks, capture replay, partial occupancy and ledger reconciliation. Calendar focus restored on Escape and Close. See [reproduction](phases/17-release/HOW_TO_TEST.md) and [cleanup notes](phases/17-release/ERROR_HANDLING.md). Payment worker also processes refunds. Keep it disabled while refunds are deferred.

69 Node tests, lint, typecheck and build passed. Bundle size warning remains. Disposable PostgreSQL passed 21 SQL suites twice and eleven concurrency checks. Chrome passed 390 and 1280 px with simulated Auth, local handlers and SQL. Linked db:lint passed with warnings on Phase 11. Default db:test still expects three missing V1 rooms. Five baseline suites passed with temporary fixtures and rollback.

Hosted project remains at Phase 11. No hosted changes authorized. For future authorized deployment apply migrations 12 through 16 in sequence, deploy operations, then redeploy all authenticated functions using the shared access check. See [database guide](DATABASE.md#phase-16-reports-and-platform-operations). No platform operator seeded. Provision verified UUID separately in dedicated development. Validate account suspension across all protected endpoints. V2 reports exclude legacy financial records and approximate historical inventory using current activation.

Remaining integration checks include Google sign-in and return paths, Storage, scheduled expiry and synthetic mail, payment worker scheduling, signed Razorpay Test Mode capture and payment.failed delivery, and deferred refunds. Do not trigger provider charges or refunds without authorization. Do not persist test rooms without approval.
