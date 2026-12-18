# Phase 12 · Front desk and guest stays · how to test

Use a disposable V2 environment through 20261217001100_front_desk.sql with front-desk and property-team available. No extra credentials. For SQL replay follow [setup](../02-database/HOW_TO_TEST.md) and choose a free port. Run npm test for handler coverage. With the scratch directory from the setup guide use `npm.cmd run db:test -- --disposable $scratch 55485`. Default linked tests require V1 seed data.

1. Create synthetic Pine Ridge Inn with two active Twin units sleeping two at ₹2,000 each. Assign a receptionist and manager. Open My hotels, View dashboard, Front desk. Repeat at 390 and 1280 px.
2. Select New stay, Phone, synthetic guest name and ten-digit phone. Use today through tomorrow in IST. Select both units with one adult each. Confirm. Expect zero guests in house.
3. Check in first room with one adult and one child. Expect one occupied room, two present and second room reserved. Check in second with one adult. Expect two occupied, three present.
4. Check out first. Expect one occupied and one present. Try final departure with outstanding balance as receptionist. Expect refusal. Record ₹4,000 cash. Check out last room. Verify zero present, zero outstanding and receipt in Desk activity. Search absent guest then Clear filters.
5. Repeat using partial receipt and manager exception. Verify reason and remaining amount, then record final receipt. Try No-show for external stay and immediate check-in for walk-in. Verify room availability after each action.
6. Use SQL fixtures for overdue timestamp, access revocation, duplicate receipt and concurrent claims. Dispose of synthetic database and close test tabs. Never seed the shared project for this rehearsal.

Run [room journey SQL](../../../../supabase/tests/room_journey.sql) in a disposable database with migrations through Phase 11 or later. The script runs in one transaction and rolls back. Phase 12 automatically adds arrival and settlement checks. Simulated captures only. No provider requests.
