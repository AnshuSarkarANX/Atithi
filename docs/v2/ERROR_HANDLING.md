# Failure handling strategy

| Failure | User experience | System response |
|---|---|---|
| Invalid input | Inline field message, focus first error, retain other fields | Validate again server-side before writes |
| Expired session | Sign in and resume safe selection | Purge private cache and reauthorize |
| Wrong hotel or revoked role | Access unavailable, return to My hotels | Deny operation without exposing another hotel's records |
| No results | Show selected constraints and editable alternatives | Return empty result distinct from outage |
| Rate or availability changed | Explain conflict and offer fresh review | Abort transaction, refresh quote, never silently substitute |
| Lost response | Show pending state and retry safely | Reuse request key, reject different payload on same key |
| Expired hold | Show expired and offer new search | Release inventory and reconcile late capture separately |
| Payment uncertain | Show verification pending, avoid second charge | Verify signature, order, amount, currency and provider capture. Deduplicate events and reconcile out-of-order delivery. |
| Refund or email failure | Show refund pending or delivery warning | Persist work, retry with bounded backoff, surface exhausted retries for operator review |
| Dashboard refresh failure | Label last successful snapshot and show retry | Keep prior same-hotel values, never invent zeros |
| Upload failure | Retain draft and offer retry | Validate ownership, size and type. Clean orphan uploads. |
| Migration discrepancy | Pause rollout | Roll back uncommitted changes, compare snapshots and prepare corrective migration |

Use accessible status messages and persistent errors near controls. Reserve dismissible toasts for feedback. Log correlation ID, operation, property identifier, outcome and safe failure code. Exclude secrets, tokens, personal details and raw payment payloads from diagnostic logs. Record recovery and retest in active phase.
