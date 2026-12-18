# Phase 10 · Quotes, holds and My bookings · how to test

Use a disposable database with migrations through 20261217000900_reservations.sql and the current reservations, marketplace and hotel-selection functions. Use synthetic verified guests A and B. Run npm run dev. Repeat at 390 and 1280 px.

1. Publish Pine Ridge Inn with two online Twin units sleeping two each, ₹2,000 nightly and 25% advance. Choose four adults, two rooms, two free nights. Review both Twin rooms and continue to guest details signed out.
2. Sign in as A. Verify dates and selection survive. Enter a test name and ten-digit phone. Review ₹8,000 total, ₹2,000 advance and ₹6,000 remaining. Check availability in B before holding.
3. Review the same offer as B. Submit both holds concurrently. Expect one reference covering two rooms and a conflict for the other guest. Check both lists. Replay the winning request with identical ID and version. Expect identical reference and expiry. Change the payload under the same key and expect a conflict.
4. On another date drop the first successful hold response using a test proxy. Retry without editing. Expect one booking. Open all bookings. Select Confirmed, then add Awaiting payment. Search Pine and filter by check-in. Clear filters. With eleven stays, Next shows the last entry. Check a foreign reference is unavailable.
5. Let the hold expire. Confirm status and restored availability. Dispose of the database and test tabs. No charges or messages.

Run npm test for handler tests. [Database rehearsal](../../../../supabase/tests/rehearse-properties.mjs) runs all SQL suites and the two-connection race. Follow [local setup](../02-database/HOW_TO_TEST.md).
