# Session handover · 18 December 2026

Phase 18 navigation revision: unified role-specific navbar and notifications, Add hotel on My hotels, compact chart summaries, three-dot hotel actions, 60/40 desktop dashboard, neutral occupancy borders and email-only account identity. New `20261221000700_account_notifications.sql` and communications Edge deployment required before frontend release. User review and hosted deployment pending.

21 December 2026 · User-reported hosted push listed six role migrations pending and failed at the first membership lifecycle statement (SQLSTATE 25P01). Corrected atomic migration passed standalone extended-protocol execution, upgrade/rollback, all 28 SQL suites twice, 13 concurrency/recovery checks, paid journey and ESLint. User to retry linked push; no hosted migration run by the assistant. See Phase 18 release checklist.

Exclusive accounts and owner/staff homepages Phase 18: All Phase 18 steps complete locally. Owner portfolio and staff hotel dashboards use Chart.js daily occupancy (6 months/year), current band color and live guest/room capacity pies. 28 SQL suites twice, 84 Node tests, existing concurrency, paid journey, lint/typecheck/build and 375/1280 simulated browser checks passed. Linked read-only preflight found zero role conflicts and existing lint warnings. The subsequent user-reported push listed six pending role migrations. [Final review](phases/18-role-accounts/REVIEW.md) and [release checklist](phases/18-role-accounts/HOW_TO_TEST.md) preserve verification and deployment instructions. Production React Router audit advisories remain.

Chart polish review: rounded monotone curve rendering verified on mobile/desktop with unchanged daily values. Linked read-only actual occupancy count is zero. No hosted change; coordinated release pending.

Find a Stay layout updated to joined controls with mobile Filters inside the search box, always-open desktop filters and an independently scrollable hotel list. Short desktop viewports keep filter heading and actions visible with independently scrolling options. Local mobile, tablet and desktop browser tests and frontend checks passed. Review pending.

Homepage search layout revised into a joined responsive form with Atithi colors. Destination, date and occupancy picker interactions verified at 375, 919 and 1280px. Results search retained. Review pending.

App-wide padding reduction applied to all 15 stylesheets and development Tailwind utility. Design padding values updated. Toast close-button clearance and control minimum sizes retained. Local desktop and mobile checks passed. Review pending.

Desktop calendar month switching now has a 320ms directional Motion transition and stable six-week grid. Rapid navigation and keyboard focus verified. Reduced-motion swaps immediately. Review pending.

Motion 15.0.3 and the free Motion AI Kit 14.5.0 installed for project Codex. Nine skill entries in `.agents/skills` and MCP configuration in `.codex/config.toml` verified. Server discovery requires a new session. Calendar scroll animation tuned to 45% touch movement and 680ms tween, including wheel bursts. Reduced motion settles immediately. Local verification passed. Review pending.

Mobile calendar now advances one month per swipe and preloads two consecutive months ahead. Thin scrollbar uses 20% opacity. Header and date/action summary stay fixed. Desktop navigation preserved. Local verification passed. Review pending.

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

Historical Phase 16 handover described hosted Phase 11. Latest read-only verification supersedes this: schema through child policies 20261218000200, with seven pending migrations. Follow Phase 18 release checklist for coordinated deployment. See [database guide](DATABASE.md#phase-16-reports-and-platform-operations). No platform operator seeded. Provision verified UUID separately in dedicated development. Validate account suspension across all protected endpoints. V2 reports exclude legacy financial records and approximate historical inventory using current activation.

Remaining integration checks include Google sign-in and return paths, Storage, scheduled expiry and synthetic mail, payment worker scheduling, signed Razorpay Test Mode capture and payment.failed delivery, and deferred refunds. Do not trigger provider charges or refunds without authorization. Do not persist test rooms without approval.
