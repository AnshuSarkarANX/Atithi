# Phase 13 · Occupancy calendar · review

17 December 2026 · Phase 12 accepted. Phase 13 accepted. User authorized Phase 14.

[Changes](IMPLEMENTATION.md) · [Test cases](TEST_CASES.md) · [How to test](HOW_TO_TEST.md) · [Recovery](ERROR_HANDLING.md)

| Screen | Mobile | Desktop |
|---|---|---|
| Calendar | Day list | Week |
| Booking and move | 390 px | 1280 px |

Chrome used synthetic identity, real local handlers and disposable PostgreSQL. Desktop captured after mobile move. Review same-type reassignment before arrival, maintenance permissions and completed history. V1 booking management stays on original workflow.

64 Node tests passed. Lint, typecheck and build passed with existing bundle warning. Linked db:lint exited successfully with warnings on Phase 11. Default linked db:test failed on missing fixture rooms. All five linked suites passed with rolled-back fixtures. Disposable db:test passed 18 SQL suites on upgrade and clean install plus eight concurrency scenarios after retry. No hosted changes. Phase 12 and 13 deployment pending. Payment checks deferred until app completion.

[Progress](../../PROGRESS.md)
