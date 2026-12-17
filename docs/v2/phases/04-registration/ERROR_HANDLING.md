# Phase 04 · Hotel registration · error handling

- Invalid details return 400. Correct the field and save again. Publication checks the stored draft. Missing requirements leave it editable.
- Expired identity or denied membership returns 401 or 403. Sign in with the verified owner account. Staff cannot claim ownership with a property ID.
- A stale revision or blocked transition returns 409. Reload the saved version before editing again. Platform clearance is required for a platform pause.
- Details save before upload. Retry a failed upload with a supported photo. A definite database rejection discards the new object. An uncertain commit retains it for reconciliation. Compare private bucket paths to saved covers before any manual cleanup. Missing preview alone does not delete data.
- The initial test harness bound one parameter as UUID and text. Explicit casts fixed the fixture. Chromium interception initially omitted disk file bytes, so the server rejected an empty upload. Passing the JPEG as an in-memory file restored the complete multipart request. Both viewport runs then passed.
