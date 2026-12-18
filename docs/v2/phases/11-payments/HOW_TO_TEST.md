# Phase 11 · Advances and decisions · how to test

## Local checks

Run npm test. Follow [disposable PostgreSQL setup](../02-database/HOW_TO_TEST.md). An optional final argument selects the port, for example `node supabase/tests/rehearse-properties.mjs $scratch 55476`. The runner replays migrations, rollback fixtures and competing connections.

## Isolated Razorpay test environment

1. Apply through 20261217001000_payments.sql. Keep atithi-expire-holds enabled every minute. Configure RAZORPAY_KEY_ID with a test key, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET and an independent high-entropy ATITHI_PAYMENT_WORKER_SECRET as Edge secrets. Never expose secrets through Vite. Deploy payments with the repository config. The handler validates Auth, webhook HMAC or the private worker header.
2. Enable automatic capture on the shared test account. Subscribe the test payment.captured webhook to the payments function URL. Check [Razorpay integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [signature validation](https://razorpay.com/docs/webhooks/validate-test/) and [refund idempotency](https://razorpay.com/docs/api/refunds/create-instant/).
3. Schedule `node supabase/payment-worker.mjs` every minute on a trusted host with SUPABASE_URL and the matching worker secret injected. Monitor exit status and aggregate counts. Verify delivery and reconciliation on the disposable project before release.
4. Publish Pine Ridge Inn with approval, flexible cancellation and two Twin rooms at ₹2,000 per night, 25% advance. Use four adults over two future nights. Guest submits ₹8,000 stay. Pay ₹2,000 in Test mode from My bookings. Expect pending approval, two-hour deadline and ₹6,000 balance. Replay capture. Confirm one payment event.
5. Open the individual dashboard as owner or manager. Approve. Check guest status, preview ₹2,000 refund and confirm cancellation. Verify released inventory, processed refund and payment history. Repeat with decline and timeout. Verify a receptionist and unrelated manager cannot decide.
6. Repeat instant and approval modes at 0%. No provider calls expected. Try cancellation across cutoff, late capture and simultaneous decisions. Check [expected results](TEST_CASES.md). Repeat on mobile and desktop. Dispose of synthetic records and disable disposable webhook and scheduler after reconciliation.
