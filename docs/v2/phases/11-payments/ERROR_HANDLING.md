# Phase 11 · Advances and decisions · error handling

## Runtime

- Fail closed on missing credentials or live keys. Invalid signatures and mismatched provider records cannot confirm stays. Unknown outcomes leave status unresolved. Use Check payment and reconcile the existing order before retrying. Creation has a 45-second lease. If a provider order exists without a stored ID, reconcile its booking receipt in the test dashboard before retrying.
- Duplicate captures serialize on the reservation. Expired and cancelled stays never reopen. Recheck guest refund previews at the deadline. Losing approval or cancellation requests must reload.
- Reconciliation prioritizes refunds, takes up to 30 jobs per invocation and checks unpaid orders through 24 hours after hold expiry. Signed webhooks still handle late captures. Refunds reuse the booking UUID as idempotency key. Claim delay starts at 30 seconds and doubles to one hour. After ten attempts or explicit failure show review required. Verify provider status before intervention. Monitor worker failures. Never log credentials or raw payment or guest data.

## Rehearsal recovery

Dashboard SQL initially had an ambiguous payload reference. Qualified the reservation column and reran. One Windows rehearsal printed all passing cases then stalled during process shutdown. Stopped its verified Node process. A subsequent default-port startup also failed. Added an optional port argument. Final run on 55476 passed and exited cleanly. Hosted services unchanged.
