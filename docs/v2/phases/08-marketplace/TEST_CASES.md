# Phase 08 · Destination search · test cases

| Scenario | Evidence |
|---|---|
| Reload a Wi-Fi filtered, price-sorted Tenga search and verify stay total and destination | Chromium passed at 390 and 1280 px |
| Five adults in two rooms cannot fit two doubles. Three-room alternative requires explicit selection | Chromium and [Node tests](../../../../tests/marketplace.test.mjs) passed |
| Autocomplete via keyboard, manual allocation restored from alternative, recent property after breakdown, single form after sorting | Final Chromium run passed at both sizes |
| Published locations only, draft and paused exclusions, scoped lookup, date rejection, no direct RPC grants | [SQL tests](../../../../supabase/tests/marketplace.sql) passed on both migration paths |
| One offer per hotel, sort order, full-stay bounds, amenity and policy filters, alternative budgets, pagination, invalid URLs and signing failure | Node tests passed |
| Hosted Storage signing and delivery, hosted Edge, offline browser recovery, exhaustive keyboard navigation and production-scale performance | Pending integration checks |
