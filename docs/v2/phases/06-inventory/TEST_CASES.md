# Phase 06 · Room and meal inventory · test cases

| Scenario | Evidence |
|---|---|
| 06-01 · Create two rooms, save a dish while a room draft stays open, save retained floor | Chromium passed at 390 and 1280 px |
| 06-02 · Reject a duplicate within one hotel, roll back earlier batch entries and allow the same numbers elsewhere | [SQL suite](../../../../supabase/tests/property_inventory.sql) passed on upgrade and clean install. Browser correction passed |
| Scope, stale edits, cross-hotel types, manager writes, receptionist denial, cascade and exact prices | SQL passed |
| Protect booked capacity, reserved rooms and final active room | SQL passed |
| Concurrent batches both request 103 | [Rehearsal](../../../../supabase/tests/rehearse-properties.mjs) passed with two connections, one PT409 and exactly two saved rooms |
| Photo upload, preview and removal | Chromium with simulated Storage, SQL metadata fixtures and real local request handler |
| Invalid amounts, malformed batches, forged caller, duplicate selectors, stale photos, bad file and conflict cleanup | [Node tests](../../../../tests/property-inventory.test.mjs) passed |
| Real OAuth, hosted Edge and private Storage policies, network interruption, keyboard-only navigation, live role revocation and signed URL expiry | Pending integration checks |
