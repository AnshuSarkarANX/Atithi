# Phase 10 · Quotes, holds and My bookings · test cases

[Reproduction and cleanup](HOW_TO_TEST.md) · [SQL fixtures](../../../../supabase/tests/checkout.sql) · [Handler tests](../../../../tests/reservations.test.mjs)

| Case | Observed outcome | Result |
|---|---|---|
| Identical retry after pause | Same reference and deadline. Changed name under same key refused | Passed |
| Two concurrent guests claim last two units | One parent, two allocations, loser receives conflict and no allocation | Passed |
| Quote with one dinner and one skipped night | ₹6,100.02 total, ₹1,525.01 advance. No allocation until hold | Passed |
| Menu price changes before hold | Stale quote refused. Requote succeeds. Snapshot survives dish removal | Passed |
| Identity and access | Unverified guest rejected. Foreign guest sees no booking. Browser roles cannot call RPCs | Passed |
| Tampering | Forged email, price, quantity, mismatched child ages and checkout meals rejected | Passed |
| Expiry | Availability and expired status correct before cleanup. Cleanup removes allocations | Passed |
| Chrome 390 and 1280 px | Simulated sign-in return restores selection. Dropped first response and successful retry produce one booking. No horizontal overflow | Passed |
| Single list | Combined hotel, date and multiple statuses, empty state, clear, second page and expired filter exercised | Passed |
| Real Google, hosted functions, scheduled execution and full keyboard pass | Isolated staging required | Pending |

Browser used the built app and local handlers against disposable PostgreSQL. Session, callback return target, account profile and notifications were simulated. Ten expired synthetic records exercised pagination.
