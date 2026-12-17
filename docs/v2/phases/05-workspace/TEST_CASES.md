# Phase 05 · My hotels and property dashboard · test cases

| Scenario | Evidence |
|---|---|
| Verified membership, two hotel summaries, initial room count, skipped versus explicit choice and unauthorized completion | [Workspace SQL](../../../../supabase/tests/workspace.sql) on both database paths |
| Repeated revision, duplicate section, deleting a saved field, milestones isolated by property | Same SQL suite passed |
| Two database connections save facilities at the same revision | One commit, one PT409, one milestone in the [rehearsal](../../../../supabase/tests/rehearse-properties.mjs) |
| Explicit none and restricted fields | [Endpoint tests](../../../../tests/registration.test.mjs) passed |
| Search, draft switching, optional answers, 70 → 80 → 90 → hidden and viewport overflow | Local Chromium at 390 and 1280 px with synthetic session, substituted photos and PostgreSQL RPCs |
| Real signed photo delivery, hosted OAuth and Edge deployment, network failure UI, keyboard-only pass and live revocation in a browser | Pending dedicated integration checks |
