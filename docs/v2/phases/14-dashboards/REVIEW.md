# Phase 14 · Operational metrics · review

17 December 2026 · Phase 13 accepted. Phase 14 accepted. User authorized Phase 15.

[Implementation](IMPLEMENTATION.md) · [Test cases](TEST_CASES.md) · [Manual checks](HOW_TO_TEST.md) · [Recovery](ERROR_HANDLING.md)

| Screen | Mobile | Desktop |
|---|---|---|
| My hotels | 390 px | 1280 px |
| Individual dashboard | 390 px | 1280 px |

Browser fixture has six active rooms, one under maintenance today and tomorrow. Two guests occupy one room. Live occupancy is 20%. The seven-day forecast is 10 of 40 operational room nights, or 25%. The separate SQL fixture exercises partial arrival. Historical capacity uses current room activation and retained maintenance blocks.

65 Node tests, lint, typecheck and build passed. Existing bundle warning remains. Linked db:lint exited successfully with warnings on the hosted Phase 11 schema. Default db:test lacked three rooms. Five baseline suites passed with temporary fixtures and rollback. Disposable PostgreSQL passed 19 suites twice and eight concurrency checks. Chrome used local team and desk handlers with simulated identity and payment ledger. Hosted data and deployment unchanged.

[Progress](../../PROGRESS.md)
