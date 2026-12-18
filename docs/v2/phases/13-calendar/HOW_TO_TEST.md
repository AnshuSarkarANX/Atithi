# Phase 13 · Occupancy calendar · how to test

Use a disposable database with synthetic accounts. Run npm run db:test -- --disposable <embedded-postgres-directory> <unused-port> for SQL replay. See [database notes](../../DATABASE.md) for app setup. Use one published hotel, a verified manager, a receptionist and three active rooms of one type.

1. From dashboard open Room calendar. Verify IST, day list at 390 px and week at 1280 px. Try 14 and 30 days, scroll, switch room type, choose a future start and return to Today.
2. Select an available room and New stay. Verify room and date selected. Choose phone and two nights, enter synthetic guest details and confirm. Open the booking and move to the second room. Check both rows, original price and desk history.
3. In another session block the third room for the second night as manager. Submit a stale move. Expect conflict and original room preserved. Verify receptionist cannot create maintenance. Remove block in Rates.
4. Check in, record receipt and check out from the drawer. Confirm move disappears after arrival, recorded guests change and room returns to inventory. Try another hotel's URL without membership. Expect denial.
5. Discard local database. No live charges or hosted setup needed.
