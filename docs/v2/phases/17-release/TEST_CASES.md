# Phase 17 · Integration and release review · test cases

| ID | Scenario | Observed | Result |
|---|---|---|---|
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
