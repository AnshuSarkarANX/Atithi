# Phase 15 · Inquiries and notifications · how to test

Use disposable PostgreSQL with synthetic Google identities. Run npm run db:test -- --disposable <embedded-postgres-directory> <unused-port>. [SQL suite](../../../../supabase/tests/messages.sql) runs on upgrade and clean install. The harness stubs Auth, Storage and cron. For UI testing deploy communications to a dedicated dev stack with all migrations.

1. Open a published listing as guest. Choose Ask the hotel, type a question and alternate address, reload and check both values. Sign in if needed, review and send. Try from a marketplace booking too.
2. Open that hotel dashboard as receptionist. Verify unread badge. Open inquiry from notifications. Confirm hotel, reference, verified sender and unverified alternate. Reply, then confirm resolution. Another staff member cannot reply again.
3. Open guest notifications. Check both reply and resolution. Open one, verify matching thread and read history. Confirm a different guest and staff of another hotel cannot access the thread. Repeat at 390 and 1280 px.
4. On a disposable database invoke select atithi_private.deliver_alerts(true) to simulate failure. Check attempts and retry_at. When due, call select atithi_private.deliver_alerts() twice. Check one private test_mail row per alert and unchanged booking state. SQL suite covers five failures, stale reminders and revocation.
5. Discard the disposable database. On future authorized deployment inspect cron.job for atithi-test-alerts and verify recent cron.job_run_details. No external email is needed.
