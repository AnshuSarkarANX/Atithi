# Phase 17 · Integration and release review · review

18 December 2026 · Phase 17 local review ready. **Release blocked.** User acceptance pending.

Meal and guest assignment revision ready for local review. 75 Node tests, lint, typecheck and build passed. Disposable PostgreSQL passed 23 SQL suites twice and the concurrent/paid journey checks, including the meal policy migration. Chrome passed single and three-room bookings with nine adults, two children and five nights at 375/1280 px. Linked db:lint passed with existing warnings. Linked db:test still lacks three baseline rooms. Child meal policy migration and Edge deployment pending.

Date-range revision passed 73 Node tests, lint, typecheck and build. Chrome checked cross-month selections and full occupancy summaries at 375, 1029 and 1280 px. Frontend deployment pending.

Stylesheet consolidation passed 73 tests, lint, typecheck and build. Existing asset bundles emitted successfully.

Hotel page revision ready for local review. 73 Node tests, lint, typecheck and production build passed. Synthetic Chrome verification at 375/1280 px passed new-tab navigation, gallery counts and keyboard navigation, guest assignment, recommended restore and server-priced date preview. Linked db:lint passed with existing warnings. Linked db:test still fails because three baseline room fixtures are absent. No new SQL migration in this revision; disposable database evidence from the search revision remains applicable. Frontend and updated Edge Functions await deployment.

Search revision ready for local review. 72 Node tests, lint, typecheck and build passed. Disposable migration replay passed 22 SQL suites twice, including child policy and server quote, and concurrency checks. Final database test runner stalled after assertions and was stopped after its PostgreSQL server exited. Chrome preview passed at 375 and 1280 px using synthetic bookings and actual local search and selection handlers. Linked db:lint exited zero with existing warnings. Linked db:test still lacks three baseline rooms. New migration and Edge Function changes await deployment.

Account revision passed 69 tests, lint, typecheck and build with a 547.01 kB chunk warning. Local production preview passed guest and owner checks at 390 and 1280 px with simulated sessions. Database checks below predate this frontend revision.

| Gate | Outcome |
|---|---|
| npm test | 69 passed |
| npm run lint | Passed after Request global correction |
| npm run typecheck | Passed |
| npm run build | Passed with 551.13 kB chunk warning |
| npm run db:lint | Linked Phase 11 exited 0 with warnings including text to JSONB conversion |
| npm run db:test | Failed on missing V1 rooms. Five suites passed with rollback-only fixtures |

Disposable PostgreSQL 19 beta passed upgrade, clean migration replay, 21 SQL suites twice, concurrent writes and paid journey recovery. Two early runs stalled after assertions. Fresh run exited 0. Chrome used simulated Auth, local handlers and disposable SQL. One Windows cleanup failure. Retest passed at both widths after calendar focus fix. Keyboard and width checks cover selected flows only.

Supabase dry run found five pending migrations. No hosted deployment, operator grant, persistent fixture, provider call or refund. Hosted integration and Razorpay Test Mode evidence still required. Payment worker also processes refunds. Keep disabled pending separate authorization.

[Changes](IMPLEMENTATION.md) · [Cases](TEST_CASES.md) · [Reproduction](HOW_TO_TEST.md) · [Recovery](ERROR_HANDLING.md) · [Progress](../../PROGRESS.md)
