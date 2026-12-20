# Phase 17 · Integration and release review · test cases

| ID | Scenario | Observed | Result |
|---|---|---|---|
| 17-26 | Open hotel in a new tab | Tab title matches hotel name and returns to marketplace title on navigation back | Chrome pass |
| 17-23 | Single and three-room stay with 9 adults, ages 2/7, five nights | Single room auto-assigns. Multi-room steppers, hold, age chips, restore and assignment status checked at 375/1280 px. Review gated on explicit meal choice | Chrome pass |
| 17-24 | Meal plan and custom grid | Breakfast + Dinner ₹14,250, remove breakfast one night ₹13,300, individual lunch edit, sticky room header and empty No plans | Chrome pass |
| 17-25 | Hotel child meal policy authorization and quote | Guest denied, stale owner revision rejected, full guest quantities required, paise rounding and ₹3,750.25 checkout fixture verified | 75 Node tests and 23 SQL suites twice passed |
| 17-22 | Combined date range and long occupancy | Cross-month range, keyboard arrows, cancellation, URL preservation and guest ellipsis at constrained width | Chrome pass at 375, 1029 and 1280 px |
| 17-21 | Field focus on homepage | Pointer and keyboard focus computed as 1px outline with 1px offset and inherited muted green token | Chrome pass at 375/1280 px |
| 17-20 | Stylesheet relocation | All 15 application CSS files under src/styles. Build emitted expected fonts and landscape asset. 73 tests and lint passed | Pass |
| 17-17 | Hotel result link, destination heading and homepage guest modal | New tab preserved two rooms and original result URL. Age required, Under 1 selected. Desktop fields aligned on one row | Chrome pass 375 and 1280 px |
| 17-18 | Gallery counts, navigation and separate information sections | Counts 1–6 and 8 generated correct tile counts, +2 overlay, arrow and emulated touch swipe navigated, Escape closed. Four information headings present | Chrome pass |
| 17-19 | Room allocation, recommended restore and meal/date preview | Missing adult and infant, excess adult and capacity overflow detected. Restored selection. Daily meal yielded ₹4,200 for two nights and ₹6,300 for three, confirmed dates updated URL, cancel retained dates | Chrome pass |
| 17-13 | Search title long destination, date layout, 10 adults, Under 1, combination and handoff | 375 and 1280 px. Hold repeated, missing age blocked Search, API received [0], four-room result preloaded and original search count restored | Chrome preview pass |
| 17-14 | Mobile filters and desktop sidebar | Modal locked body scroll and Apply updated query. Desktop sidebar remained visible. Visual check passed after title size correction | Chrome pass |
| 17-15 | Child policy and room estimates | Free infant, paid child, adult-priced child, infant restriction and capacity limits. ₹1,700 rooms, ₹80 meals, ₹1,780 estimate, ₹445 advance | Automated pass |
| 17-16 | Database checkout and migration | ₹1,700 server quote, ₹425 advance. All 22 SQL suites passed twice and concurrency checks passed. Final runner stalled after assertions | Disposable assertions pass |
| 17-12 | Ask the hotel from a booking, simulate 503 and retry | Hotel name displayed, ID absent from page text, draft retained, correct reference submitted | Mocked Chrome pass at 390 and 1280 px |
| 17-11 | Open My account as guest and owner, then sign out | Navbar reads Atithi before and after sign-out at 390 and 1280 px | Local Chrome pass with simulated sessions |
| 17-10 | Guest and owner at 390 and 1280 px | One personal badge with 3 unread, sign-out only on account, both old URLs redirect, sign-out restores Google button | Chrome pass with mocked sessions |
| 17-01 | Search, select 3 + 2 adults, dinner, two nights | Both candidates available, ₹7,100.02 total | Local pass |
| 17-02 | Provider offline before order and during refresh | 503, PT409 on premature retry, two held rooms, recovery after simulated lease expiry | Local pass |
| 17-03 | Alter signed body, reconcile and replay twice | 401 and no capture, then exactly one ₹1,775.01 capture | Local pass |
| 17-04 | Approve, arrive and depart per room | Dashboard and front desk people/rooms agreed at 0/0, 3/1, 5/2, 2/1, 0/0 | Local pass |
| 17-05 | Settle ₹5,325.01 cash and compare report with booking | Net ₹7,100.02, completed, zero due | Local pass |
| 17-06 | Upgrade, clean replay, seed twice and concurrent writes | 21 SQL suites twice and concurrency checks passed | Disposable pass |
| 17-07 | Hotel list 503 then keyboard retry, dashboard, dialog focus and document width | Focus initially lost. Escape and Close both restored focus after fix at both widths | Chrome pass |
| 17-08 | Linked baseline | Three rooms absent. Five suites pass inside temporary seeded transaction | Default fails |
| 17-09 | Hosted migrations, protected endpoints, identity, Storage, cron and real Test Mode | Dry run only. [Remaining checks](HOW_TO_TEST.md) | Pending |
