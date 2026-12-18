# Phase 13 · Occupancy calendar · error handling

- Bad dates, forged fields, invalid line or identical destination return 400. Invalid identity or inaccessible hotel returns 401 or 403. No calendar data displayed on error. Restore access and retry.
- Reservation changed, arrived, expired, inactive destination, incompatible type or overlapping night returns 409. Refresh queries, preserve original allocation on failed move and review destination again. A stale check-in or no-show from the new client also returns 409.
- Lost move response can replay the same request key and payload. Changed body with same key is rejected. Check desk history before retry after navigation. For ambiguous maintenance writes inspect Rates first. Never log guest details.
- Linked db:test stopped at missing room fixtures. Repeated all five checks using seed data and savepoints in one rolled-back transaction. No persistent fixtures. Browser harness initially timed out locating View by exact label. Scoping to the calendar select fixed both widths.
- One disposable rerun returned exit 1 after both SQL passes. Captured output ended during concurrency checks, so exact cause unknown. Full rerun on a new port passed all eight scenarios.
