# Phase 14 · Operational metrics · how to test

Use a disposable development database with [current migrations](../../DATABASE.md). Run npm run db:test -- --disposable <embedded-postgres-directory> <unused-port>. The [metrics suite](../../../../supabase/tests/metrics.sql) creates synthetic users, hotel and rooms and rolls back.

1. Create a published hotel with three active doubles. Block 103 for today and tomorrow. Create a two-room stay tonight in 101 and 102 and a separate two-room booking for three nights starting tomorrow. Check one adult into 101 only.
2. Open My hotels. Expect one guest, 50% occupancy, one vacant room, one arrival left today and one booking tomorrow. Open the dashboard. Seven days show eight reserved nights of 19 operational nights. Expand tomorrow to see two rooms and four expected guests.
3. Open the matching front desk booking. Record no-show for 102. Confirm arrivals left drops to zero. Switch to Tomorrow. Present guests stays one. Check 30 days, reversed dates and a valid custom range. Verify departure day excluded from nights.
4. Simulate a 503 on a 30-second refresh. Verify stale label and timestamp, restore service and retry. Switch to a paused hotel with no rooms. Expect Unavailable and no prior guest names. Simulate 403 and confirm data clears.
5. Discard disposable database. Browser evidence uses separate synthetic fixtures at 390 and 1280 px. No live payments required.
