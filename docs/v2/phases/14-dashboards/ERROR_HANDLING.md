# Phase 14 · Operational metrics · error handling

- Invalid or reversed dates, oversized ranges, duplicate parameters and unscoped periods return 400. Keep editable dates and show a validation message. A failed initial fetch shows retry and an option to reset non-default periods.
- On transient refresh failure keep same-hotel snapshot, display last server timestamp, stale warning and Retry. A 401 or 403 replaces protected results immediately. A hotel switch clears selection. Never log guest details.
- Capacity zero renders Unavailable. No fake zero occupancy. Historical capacity uses current room activation and retained maintenance because room activation history is unavailable.
- First disposable run failed parsing a day alias. Added explicit AS and repeated upgrade and clean replay. Linked db:test expected three missing fixture rooms. All five baseline suites passed with temporary synthetic data inside a single rollback. No permanent seed.
- Adding previous-period display caused TypeScript to infer an empty object for the team response. Declared the existing Access type on useQuery and reran typecheck, build and Chrome verification.
- One disposable browser run ended with Windows EBUSY removing the temporary cluster directory. A retry exposed a harness assumption. The new period switch preserves expanded booking groups. Clicking an already open group hid the guest link. Updated the check to open only a closed group before following its link.
