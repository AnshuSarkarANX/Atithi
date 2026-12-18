# Phase 16 · Reports and platform operations · how to test

Use disposable PostgreSQL and synthetic accounts. Run npm run db:test -- --disposable <embedded-postgres-directory> <unused-port> for database coverage. For browser testing apply [setup](../../DATABASE.md#phase-16-reports-and-platform-operations). Keep provider credentials in Test Mode.

1. Open the hotel dashboard as an owner. Choose Reports and select today through six days ahead. Compare source, room type, occupied nights, revenue and arrival ledger with known bookings. Download CSV and verify advances, receipts, refund amounts and remaining balances. Try invalid ranges and a hotel without operational rooms.
2. As receptionist open Guest directory, search by phone and follow a stay. Try a direct report and export. Both must be denied. Verify another hotel manager and a platform-only operator cannot export.
3. Visit /admin as a hotel-only owner. Expect denial. Switch to a provisioned operator. Choose a published listing, enter a reason and enforce pause. Verify owner cannot resume. Clear platform pause and verify listing remains paused until owner resumes.
4. Flag a duplicate, dismiss it, add and remove a test location. Find a verified test account by email, suspend it and verify protected requests fail after redeployment. Restore it. Check audit events and confirm platform accounts cannot be suspended from the UI.
5. Use the rollback-only operations.sql fixture to check failed refund requeue without contacting a provider. Compare payments.sql against simulated captures and processed refunds. Inspect signed failure handling in tests/payments.test.mjs. No real refund required.
6. Discard the disposable database and downloaded test CSV. Browser evidence uses synthetic Auth, local handlers and PostgreSQL at 390 and 1280 px.
