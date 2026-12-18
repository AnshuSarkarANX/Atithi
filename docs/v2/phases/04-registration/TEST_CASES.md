# Phase 04 · Hotel registration · test cases

| Check | Evidence |
|---|---|
| Expired session, forged fields, malformed amounts and contact, wrong file signature, stale upload and cleanup after rejection or uncertain commit | Node handler tests passed |
| Verified owner, atomic first save, retry, manager denial, foreign cover, missing cover and missing rate with intact draft | [SQL](../../../../supabase/tests/registration.sql) passed on upgrade and clean install |
| Default publication, stale pause, inactive inventory, platform lock, resume without duplication, legacy availability and reserve while paused | SQL passed on both paths |
| Save, reload, edit, upload, publish, pause and resume with skipped options at 390 px and breakfast plus 25% advance at 1280 px | Local Chromium passed with synthetic auth, storage adapter and disposable PostgreSQL |
| Explicit no facilities checkbox added after browser run, real Google login, private Storage policies, hosted functions and PostgreSQL 17 | Manual verification pending |
