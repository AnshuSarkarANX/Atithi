# Phase 11 · Advances and decisions · test cases

[Handler tests](../../../../tests/payments.test.mjs) · [Database fixtures](../../../../supabase/tests/payments.sql) · [Race harness](../../../../supabase/tests/rehearse-properties.mjs)

| Scenario | Observed result |
|---|---|
| Test order and client tampering | Stored ₹1,525.01 becomes 152501 paise. Live key, unsigned caller and direct capture refused |
| Signature and provider verification | Modified webhook body, bad checkout signature, wrong currency, order, ID, amount and uncaptured payment refused |
| Instant and manual, including zero | Correct confirmation or approval state. Zero bypasses provider |
| Approval against decline | One transition wins. Loser receives conflict. Allocation count matches decision |
| Duplicate and late captures | One capture event. Expired inventory stays released. One refund claim |
| Decline, pending cancellation and paid timeout | All rooms released. Full refund queued once |
| Cancellation cutoff | Stale preview rejected. After cutoff and non-refundable guest previews return zero. Hotel cancellation still refunds fully |
| Lost refund response | Retry sends same key and amount. Processed refund cannot be claimed again |
| Hotel isolation | Manager sees own ledger. Foreign hotel denied. Browser database roles denied |
| Chrome 390 and 1280 px | Test payment, owner approval, guest preview and refund completed without horizontal overflow |

Browser used production bundle, disposable PostgreSQL 19, local payment handler, simulated Auth, Razorpay checkout and provider HTTP responses. Real provider, hosted webhook, scheduler and hosted OAuth checks pending.

17 December 2026 · User reported deployment. All 26 migration versions match. All 13 Edge Functions active. Four payment secret names present. Payments endpoint rejected invalid signature with HTTP 401. Hold expiry cron active. No payment job found in Supabase Cron. External scheduler, valid Razorpay test capture, webhook delivery, refund and hosted OAuth still unverified. Recheck with supabase migration list --linked, functions list, secrets list (names only) and an empty JSON POST with an invalid X-Razorpay-Signature. No booking writes.
