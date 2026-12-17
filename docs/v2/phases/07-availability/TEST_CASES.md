# Phase 07 · Rates and room matching · test cases

| Scenario | Evidence |
|---|---|
| Five adults, exactly two rooms, cheapest full stay, 3+2 and 4+1 splits, insufficient doubles, alternative counts | [Matcher tests](../../../../tests/rates.test.mjs) and local Chromium |
| Explicit child ages, invalid groups, deterministic ties, per-room rounding and forged requests | Node tests passed |
| Compare automatic result to exhaustive subset enumeration across 80 small inventories | All totals and guest assignments passed |
| Blocked night and different free units each night, checkout-day reuse, type closure, paused listing, active and expired holds | [SQL suite](../../../../supabase/tests/rates.sql) passed on both paths |
| Cross-hotel target denial, receptionist denial, conflicting rates, matching legacy totals and old quote rejection | SQL passed |
| Concurrent overlapping booking and maintenance | [Rehearsal](../../../../supabase/tests/rehearse-properties.mjs) committed one allocation only |
| Dashboard, base and override totals, maintenance, removal, manual 4+1 rejection and 3+2 success | Chromium at 390 and 1280 px, real local handlers and PostgreSQL with synthetic identity |
| Live Google sign-in, hosted Edge and PostgreSQL 17, performance at production scale, keyboard-only testing and UI network recovery | Pending integration checks |
