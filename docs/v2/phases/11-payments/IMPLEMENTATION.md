# Phase 11 · Advances and decisions · implementation

17 December 2026 · Phase 10 accepted and Phase 11 authorized.

- Checkout submits zero advances directly. Otherwise My bookings opens Razorpay test checkout for the server-priced amount. Payment verification checks the stored order, signature, provider capture, exact paise and INR. Signed capture webhooks use the same transition. Provider payloads never become guest records.
- The [migration](../../../../supabase/migrations/20261217001000_payments.sql) extends reservations and records deduplicated payment and decision events per hotel. Row locks serialize capture, approval, cancellation and expiry. Confirmed allocations have no expiry. Pending allocations have a two-hour deadline. Late captures queue a full refund.
- Owners and managers get the decision list on the individual dashboard. Guest cancellation checks the server preview again at submission. Dashboard counts include V1 and V2 bookings. Reporting, front desk and notifications remain separate phases.
- The [handler](../../../../supabase/functions/payments/handler.ts) uses test credentials only. [Worker](../../../../supabase/payment-worker.mjs) processes pending refunds and checks unresolved orders. Deploy together with the new client after migration. For rollback disable new test orders, keep reconciliation running for outstanding transactions, preserve events and repair via forward migration.

Local implementation only. See [setup](HOW_TO_TEST.md), [cases](TEST_CASES.md) and [recovery](ERROR_HANDLING.md).
