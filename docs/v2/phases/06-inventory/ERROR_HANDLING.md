# Phase 06 · Room and meal inventory · error handling

- Verify bearer token and property membership on every request. Missing identity or revoked rights hide the inventory. Return to My hotels or sign in again. Receptionists and unrelated owners cannot read or write this editor.
- Reject malformed payloads with 400. Correct invalid amounts, capacity, number list or image content. A 409 conflict leaves the form open. Correct duplicates directly. For a stale version, note unsaved changes, refresh, cancel and reopen that item before reapplying changes.
- Serialize writes by hotel and check item versions. Any failed unit insertion rolls back its entire batch. For protected rooms resolve active holds or bookings first. Pause before deactivating the last room.
- After a network failure check the saved inventory before retrying. A failed background refresh keeps the last same-hotel snapshot with a warning. An unavailable image preview leaves other controls usable.
- For an upload rejected by the database, remove only the newly uploaded object. On uncertain commit retain the object. Reconcile private bucket paths against saved arrays before cleaning up orphans. Review cleanup warnings server-side. No credentials or guest data belong in logs.
- Initial Node test failure came from a GET fixture serializing null into a body. Omitting the body fixed the test. All 37 cases passed on rerun. Expected duplicate and stale writes returned conflicts during testing.
