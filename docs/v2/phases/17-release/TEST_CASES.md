# Phase 17 · Integration and release review · test cases

| ID | Scenario | Observed | Result |
|---|---|---|---|
| 17-34 | Find a Stay responsive search and fixed desktop layout | 375px and 919px mobile filter inside search, apply/clear, focus restoration and URL passed. At 1280×900 and 1280×600 only the hotel list scrolled with all desktop header controls fixed; short-screen filter options scrolled while title and actions remained visible. Date/guest selection and home regression passed | Chrome pass; 75 tests, lint, typecheck and build passed |
| 17-33 | Joined homepage search | 1280px single row, 919px and 375px full-width stack, destination icon and keyboard selection, dates, child-age validation and search URL verified. Long summary ellipsis and original results layout passed | Chrome pass; 75 tests, lint and build passed |
| 17-32 | App-wide padding reduction | Computed padding and responsive widths verified on home, dates and guests, search/filter, hotel, My hotels, hotel dashboard, owner account and development at 375 and 1280px. Search controls and calendar Done retained at least 44px height. No page errors | Chrome pass; 75 Node tests, lint, typecheck and build passed |
| 17-31 | Desktop month transition | Forward and backward motion, twelve rapid month changes, stable footer, keyboard boundary focus and reduced-motion swap verified at 1280px. Touch, wheel and reduced-motion regression passed at 375×844 | Chrome pass |
| 17-30 | Motion dependency and AI Kit, smoother swipe and wheel | Motion 15.0.3 and AI Kit 14.5.0 installed. Nine skills and MCP config verified. MCP connection awaits new session. 680ms tween, five swipes, reverse, wheel burst, reduced-motion and date taps passed at both mobile heights, desktop arrows passed | Chrome pass; 75 Node tests, lint, typecheck and build passed |
| 17-29 | Slower mobile calendar motion | Short swipe continued animating after release and progressed between sampled frames before settling. Five swipes, reverse, reduced motion, date taps and desktop arrows passed | Chrome pass at 375×667, 375×844 and 1280px |
| 17-28 | Mobile calendar gesture and preload | Five consecutive fast swipes advanced one month each, reverse swipe returned one month, prefetch appended two months at a time, and scrollbar computed thin at 20% opacity. Fixed controls, date taps and confirmation verified at 375×667 and 375×844. Desktop arrows passed | Chrome pass |
| 17-27 | Mobile calendar scroll | Four successive appends, fixed heading/footer geometry, no outer or body scroll, future checkout persisted at 375×667 and 375×844. Desktop arrows passed | Chrome pass |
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
