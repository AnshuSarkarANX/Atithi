# Phase 16 · Reports and platform operations · error handling

- Reject unverified, suspended or unauthorized requests. Reject invalid dates, forged extra fields, wrong targets and blank reasons. Refresh stale listings and repeat only after review. Keep CSV generation behind a fresh permission check. No CSV on denied access.
- Transactions couple each successful intervention to an actor, reason, target and timestamp. Identical request replay returns the original success. Changed payload conflicts. Failed refund retries reuse the original provider ID or payment worker idempotency key. Do not initiate a second manual payment.
- First migration replay rejected a derived booking row with extra columns passed to desk_balance. Retained the original typed reservation and repeated both install paths. Browser test initially matched hidden pause controls for another hotel. Scoped assertion to the visible button. Windows also returned EBUSY during temporary cluster cleanup after both Chrome assertions. Retried on fresh ports.
- Default linked db:test stopped at missing V1 room fixtures. Repeated five suites with temporary seed data and rollback. No persistent fixtures or hosted changes.
