# Phase 12 · Front desk and guest stays · error handling

Validate request shape in the Edge Function. Recheck active property membership and lock property and reservation before writes. Reject wrong hotel without sharing guest details. Never log guest fields or secrets.

- Conflict or stale room availability rolls back entire operation. Refresh room choices and remove unavailable selections. Keep valid edits.
- Retry unchanged form with the same request ID while mounted. Server rejects changed payload under a used key. After reload review desk activity before repeating a receipt.
- Record actual people only on check-in. Overdue remains visible until checkout. Room exclusion and unique open visit prevent double occupancy.
- Last departure with debt fails unless manager or owner supplies a reason. Refusal rolls back room release. Staff can record receipts and retry.
- Windows browser runner printed both width passes and produced screenshots but hung on shutdown. Stopped only the verified test process. Separate SQL rehearsal exited cleanly. Mobile review found singular count labels and long filters. Corrected labels, compacted filters and reran both widths.

Linked db:test stopped at "Expected all 3 room fixtures". The hosted development project has no seeded rooms. No hosted seed or reset performed. The optional disposable command runs the full suite against temporary synthetic data. Default linked command still requires the three V1 seed rooms.

17 December 2026 · All five linked baseline suites passed with temporary fixtures. Ran seed.sql without its final commit, wrapped each suite in a savepoint, then rolled back the outer transaction. Default linked tests still require fixtures. Phase 13 remains pending.

New journey fixture initially attempted to recreate its manager per scenario. Moved setup before loop and corrected SQL delimiter. Hosted rerun passed. Windows locked first disposable directory during teardown. Reran on port 55490 and verified clean exit.
