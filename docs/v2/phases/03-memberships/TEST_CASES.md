# Phase 03 · Test evidence

| Case | Expected and observed | Evidence |
|---|---|---|
| 03-01 | Owner at A and manager at B can switch. B exposes no editing controls or roster. Unrelated account sees no invitation. | SQL and browser |
| 03-02 | Removal denies next read. Previously displayed hotel disappears on refresh. Other membership survives. | SQL and browser |
| 03-03 | Reject forged caller, malformed IDs, extra fields, unknown roles and invalid session. | Handler tests |
| 03-04 | Normalize address. Reject wrong recipient, unconfirmed account, duplicate invitation and replayed acceptance. | SQL and handler |
| 03-05 | Manager cannot administer staff. Owner cannot be revoked or assigned by invitation. | SQL |
| 03-06 | Role update immediately changes next response. Expiry, decline and cancellation leave no actionable invitation. Nine successful events recorded. | SQL |
| 03-07 | Owner removal and new verification between migrations reconcile correctly. Live allow-list revocation overrides stale snapshot. | Upgrade harness and SQL |
| 03-08 | No horizontal overflow or uncaught page errors in checked views. Updated brand and visibility refresh verified after first pass. | Chromium, 390 and 1280 px |

[SQL tests](../../../../supabase/tests/memberships.sql) · [Handler tests](../../../../tests/property-team.test.mjs) · [Reproduction](HOW_TO_TEST.md)
