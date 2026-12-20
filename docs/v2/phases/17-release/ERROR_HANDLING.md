# Phase 17 · Integration and release review · error handling

Meal and guest assignment revision. First browser run found the missing-guest message duplicated in the summary. Consolidated the message in the sticky assignment line, with a summary link for incomplete allocation. Retested all room/viewport combinations. Review confirmation is tied to the exact choices to avoid stale asynchronous reviews. If a meal becomes unavailable, remove it or choose another plan. Policy edits require the current property revision, and server quote rejects inconsistent guest servings.

Hotel page revision. A browser test initially moved an infant to an already full room. The actual selection handler rejected the estimate; confirmed the capacity error, restored the recommendation and retested live pricing. Desktop row check initially expected identical top pixels; measured controls were within one pixel and on the same row. Invalid or unavailable date previews block confirmation until a valid estimate or an explicit selection of the new recommendation. Cancelling leaves the previous stay intact.

Search revision. First disposable rehearsal omitted the new migration in its upgrade-only list and hit Windows EBUSY cleanup. Added migration to the upgrade list and replayed successfully. Initial browser assertion inspected the search card heading before navigation completed. Retest waited for property editor and passed both widths. Missing child ages prevent submission. Failed policy capacity or availability rejects the estimate and quote. Existing bookings use their saved snapshots.

Expanded SQL quote fixture initially had a mismatched dollar-quote terminator. Corrected and reran. All assertions passed, but the final runner stalled after PostgreSQL shutdown and was stopped. Visual review found inherited oversized headings, corrected and confirmed at both viewport sizes.

Ask the hotel shows “Your booking” until the hotel name is available. Failed lookups offer Retry without clearing the question or displaying the booking ID.

Account revision. First browser check timed out loading the local dev server. Retested with a dedicated production preview and mocked sessions. Sign-out failures retain the session and offer retry through the same button.

- Provider unavailable. Keep the hold, show pending status and avoid creating another order during the 45-second lease. After recovery reconcile the existing order. Reject tampered bytes with 401. Repeated captures must leave one event.
- Calendar dialog. Close before DOM removal so native focus can return to the trigger. A failed hotel list request must expose a keyboard-accessible retry.
- Missing linked fixtures. Keep the default failure visible. On dedicated development only, run the seed inside an outer transaction without its commit. Wrap each baseline suite in a savepoint, roll back each suite, then roll back the outer transaction.
- Windows cleanup. Two runners stayed open after successful assertions and one browser rehearsal hit EBUSY during temporary directory removal. Confirm database process exited before stopping only stranded test runners. Rerun on an unused port and require exit 0.
- Hosted migration or deployment failure. Stop rollout. Confirm migration history, preserve the access check and align protected functions with the deployed schema before reopening access. Do not enable the payment worker while refund processing remains deferred.
