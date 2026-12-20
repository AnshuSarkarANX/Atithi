# Phase 17 · Integration and release review · how to test

Date range revision. Open the calendar from the single search date field. Select the last day of the current month and a later day in the next month. Verify the highlighted range and night count, confirm, and search. Check both dates in the URL. Reopen and cancel an incomplete selection, then verify the previous dates remain. Repeat at 375, 1029 and 1280 px with a long guest summary.

Hotel page revision. At 1280 and 375 px, search two rooms with four adults and one infant, open See rooms in a new tab, and verify the original search remains available. Review all gallery counts from one through six plus eight, click a photo, navigate with arrows and close with Escape. Check description, amenities, times and location sections. Remove and reassign the infant, overfill a room and restore recommended rooms. Select a daily meal, open Change dates, increase the stay from two to three nights and verify the server total recalculates before confirming. Confirm the URL, room types and daily menu survive, then try changing dates and cancelling. On the homepage, check all desktop search controls share one row, destinations are outside the panel and the child age selector requires an explicit age.

Search revision. Use 375px and 1280px. Choose a long destination with a district and state, hold the Adults increase button to reach 10, add a child and ensure Search and Done require an age. Choose Under 1 and search for one room. Verify a valid multi-room combination appears as a normal result, with the hotel link opening that precise combination. Return to results and ensure original room count and age remain. Verify mobile Filters backdrop, Apply, Clear and Close, and desktop sidebar. In the property inventory, enable child pricing for a test room type with free through 5, adult from 12, paid child ₹100 and extra adult ₹250 per night. One adult, ages 0, 7 and 12, two nights at ₹500/night with one adult included should cost ₹1,700. Reject infants when disabled and verify capacity limits, then add meals and review the server quote.

From My bookings, choose Ask the hotel. Verify the heading matches the hotel name without a booking ID. Simulate a failed reservation lookup, type a question, restore connectivity and retry. Verify the draft remains and the inquiry references the selected booking.

Account revision. As guest and owner, verify My account has one Notifications link and one Sign out button. Check bookings, My hotels and alerts have no sign-out action. Open /account/notifications and /account/notifications/history and verify current unread and read views respectively. Sign out from My account and check Continue with Google returns.

Use Node 24 and a disposable PostgreSQL installation. From repository root in PowerShell, with project dependencies installed, run

```powershell
$pg = Join-Path $env:TEMP atithi-phase5-pg
npm.cmd install --prefix $pg embedded-postgres@19.0.0-beta.20
npm.cmd run db:test -- --disposable $pg 55522
```

Choose an unused local port. Expect both sets of SQL suites, concurrency checks and “Paid guest journey and provider recovery passed” followed by exit 0. The harness starts an isolated cluster, simulates Supabase dependencies and removes its own cluster on normal shutdown. No hosted credentials needed.

1. Inspect [release.mjs](../../../../supabase/tests/release.mjs). Search Journey Lodge for two nights from today in Kolkata. Select a triple and double, five adults and one dinner. Check total ₹7,100.02 and advance ₹1,775.01.
2. Simulate lost provider connectivity before order creation and during refresh. Expect 503, immediate order retry blocked, both rooms held. Advance the test lease only. Restore connectivity, reject tampered callback, refresh, replay signed capture twice. Expect one captured event and approval pending.
3. Approve, check in three then two guests, record ₹5,325.01 cash and check out each room. Compare front desk and dashboard after every step. Expect completed guest booking, zero due, report net ₹7,100.02.
4. In Chrome at 390×920 and 1280×920 use a synthetic owner, six rooms with one maintenance block and one occupied room. Intercept property-team with 503 on /partner. Restore it and activate Retry with Enter. Verify 20% occupancy. Open View dashboard with Enter. Open the hotel calendar, focus a confirmed stay and press Enter. Check focus inside dialog. Close with Escape, reopen and activate Close with Enter. Both routes should restore focus to the same room button. Check document width stays within viewport.
5. For hosted checks follow [deployment order](../../DATABASE.md#phase-16-reports-and-platform-operations) only with authorization. Use dedicated development, synthetic identities, test inventory and Razorpay Test Mode. Verify Google return paths, photo uploads and signed reads, hotel isolation, suspension, hold expiry, private alerts and signed capture and failure delivery. Check queued refunds before enabling any worker. Remove only authorized synthetic records. Never seed or reset a shared project for this test.
