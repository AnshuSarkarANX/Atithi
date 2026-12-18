# Phase 12 · Front desk and guest stays · review

17 December 2026 · Phase 11 accepted. Phase 12 ready for local review. Awaiting acceptance and explicit authorization for Phase 13.

[Implementation](IMPLEMENTATION.md) · [Manual checks](HOW_TO_TEST.md) · [Cases](TEST_CASES.md) · [Recovery](ERROR_HANDLING.md)

| Screen | Mobile | Desktop |
|---|---|---|
| Two-room phone booking | 390 px | 1280 px |
| One room in house | 390 px | 1280 px |
| Checkout and cash receipt | 390 px | 1280 px |

Review booking-level settlement and automatic walk-in arrival. Final departure with debt needs a manager or owner reason. V1 stays remain on original workflow and continue to block room conflicts.

63 Node tests, lint, typecheck and build passed. Existing bundle-size warning remains. Linked db:lint exited successfully with warnings on Phase 11 schema. Linked db:test stopped at missing V1 room fixtures. Disposable npm db:test passed all 16 SQL suites on upgrade and clean install plus seven concurrency scenarios. Chrome confirmed both widths with simulated Auth. Runner required teardown after both success messages.

No deployment or changes to hosted data. Deferred payment and scheduler checks remain for app completion.

[Progress](../../PROGRESS.md)

17 December 2026 · All five linked baseline suites passed with temporary fixtures. Ran seed.sql without its final commit, wrapped each suite in a savepoint, then rolled back the outer transaction. Default linked tests still require fixtures. Phase 13 remains pending.

17 December 2026 · Hosted rollback-only checks passed registration, workspace, property inventory, rates, marketplace, selection, checkout and room journey. Paid scenarios used simulated capture records. Temporary inventory removed by rollback. Phase 12 online check-in and settlement passed locally. No provider charges, refunds or scheduler changes. Phase 13 still pending.

17 December 2026 · User accepted Phase 12 and authorized Phase 13.
