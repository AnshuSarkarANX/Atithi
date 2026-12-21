# Phase 18 · Test cases

Run on synthetic identities and isolated fixtures; record observed behavior and exit status for each step. 18.1 source audit and disposable conflict preflight passed; feature cases below still await implementation.

| ID | Scenario | Expected |
|---|---|---|
| 18.1-A | Inspect all Edge Functions, effective SQL and routes | Pass: 15 functions mapped; four current legacy profile consumers identified; protection gaps recorded |
| 18.1-B | Rehearse read-only preflight with fake mixed owner/staff, two staff hotels, duplicate verified email, unverified/stale rows, legacy role and invitation conflicts | Pass: full local migration replay and 20 aggregate output rows; 16 expected counts asserted, exit 0. Saved script rerun passed assertions, then stalled on shutdown and was interrupted after port closed. No hosted access. Targeted ESLint and Node syntax check passed. |
| 18.2-A | Upgrade from V2 with conflicting multi-staff, mixed owner/staff or duplicate verified email; roll back each | Pass: migration rejected each with PT409; no rows lost, successful clean upgrade then preserved original membership and V1 snapshots |
| 18.2-B | Backfill accepted staff and existing owners, active and removed history | Pass: known accept date retained, unknown dates flagged estimated; owner multi-hotel allowed; active staff unique; invalid removal timestamp rejected; revoked membership excluded; rejoin creates new UUID; history unaffected by current designation change |
| 18.2-C | Simultaneous direct staff assignments to different hotels | Pass: exactly one committed, other rejected by unique index (23505) |
| 18.2-D | Existing V2 clean/upgrade regression and preflight | Pass: 24 SQL suites twice, seed idempotence, staff and other concurrency checks, paid guest journey; final runner exit 0. Preflight 21 aggregates, exit 0. 75 Node tests and lint pass |
| 18-T01 | New guest/verified legacy owner/new owner/active staff | One canonical role; no mixed privileges; missing or invalid profile fails closed |
| 18-T02 | Existing owner with multiple hotels; mixed owner/staff or multiple staff backfill | Multi-owner accepted; conflicts reported and resolved before cutover; no lost rows |
| 18-T03 | Two simultaneous staff accepts; first hotel creation racing acceptance; retry | Only legal transition commits; no duplicate or split authority |
| 18-T04 | Invite unseen email and existing guest, wrong email, expired/cancelled | Notification/preview only to verified intended recipient; no stale accept |
| 18-T05 | Owner or staff accepts staff invite; removed staff accesses old hotel | Owner/staff cannot accept; removed guest denied old hotel on next request; history retained |
| 18-T06 | Guest with current/future bookings accepts staff invite | Warning and acknowledgment; personal active bookings read-only in account, originals and hotel ledger unchanged |
| 18-T07 | Direct protected API calls from guest, owner, staff and suspended user | Role and property designation enforced; no new guest reservation/order by owner/staff; provider reconciliation retained |
| 18-T08 | Owner of different hotel accesses legacy inventory or another hotel | Denied; verified legacy hotel authority and permitted assigned operations retained |
| 18-T09 | Visitor and each role signs in, reloads and types direct URLs; owner onboarding | Correct homepage/nav, intended Google return, no guest-layout flash for owner/staff, safe loading and error |
| 18-T10 | Owner revokes staff in one browser while staff open in another | Next request denied; profile and cached access refreshed; guest layout restored |
| 18-T11 | Two hotel sizes, occupancy bands, missing history, zero operational capacity, upcoming totals | Correct weighted monthly results, clear unavailable state, scope and count accuracy |
| 18-T12 | Owner portfolio and staff home at 375px and 1280px | Sketch layout, role-correct controls, readable charts, text equivalents and keyboard/touch access |
| 18-T13 | Existing guest booking journey, dashboard, payment and notifications regression | Existing valid operations preserved, no secret or hosted side effects |

## Step 18.3 executed

| Case | Expected / actual |
|---|---|
| 18.3-A verified guest, multi-property owner, one active staff, designation update, revocation | Pass: canonical role and staff assignment; revoked staff returns to guest. |
| 18.3-B unknown, unverified, suspended, mixed membership, duplicate verified email | Pass: PT403 or PT409 as appropriate; no privileged response. |
| 18.3-C new marketplace owner versus verified legacy owner | Pass: new owner denied four legacy RPCs, legacy owner retains scoped authority. |
| 18.3-D Edge payload and browser validator | Pass: accepts valid roles, whitelists fields, rejects malformed role/UUID/assignment/designation/legacy flag. |
| 18.3-E Chrome 375 and 1280px, mocked guest, owner, legacy owner, staff, malformed staff | Pass: ten size/role scenarios. Owner workspace only for verified legacy owner; ordinary owner direct legacy routes denied without inventory calls; guest booking link only for guest; malformed response displays retry; no horizontal overflow. |
| 18.3-F local regression | Pass: 25 SQL suites twice, upgrade/clean replay, concurrency, paid journey; 77 Node tests, lint, typecheck and build. |

18.3-F cleanup: Windows EBUSY after all SQL and concurrency assertions passed. Runner exit 1; no live data involved.

## Step 18.4 executed

| Case | Actual |
|---|---|
| 18.4-A first saved draft, retry, multiple owner hotels | Pass: single draft and owner membership; additional owner hotel allowed. |
| 18.4-B known owner/staff invite, pending invite after owner promotion, staff registration | Pass: conflicting invite or accept PT409, staff registration PT403, failed actions leave no partial state. |
| 18.4-C unknown email signs up, wrong recipient, unverified/suspended recipient, expired/cancelled, suspended inviter | Pass: only eligible intended guest can accept; stale inviter hidden; denial rolls back. |
| 18.4-D decline/revoke/change designation/rejoin/repeat acceptance | Pass: scoped owner actions, guest role restored, membership history preserved; consumed acceptance recoverable PT409. |
| 18.4-E real RPC races between two different hotels, create/accept, owner-first transaction | Pass: one compatible result per account; losing request denied, no duplicate or partial listing, pending invitations retained. |
| 18.4-F Edge handling and full regression | Pass: 79 Node tests (including authoritative PT403 and PT409 forwarding), lint, typecheck/build. 26 SQL suites twice, 13 concurrency/recovery groups and paid guest journey. Initial EBUSY cleanup fixed; final disposable run exit 0. |

18.5 executed: `guest_roles.sql` verifies owner/staff quote, hold, history, inquiry and personal payment denial; staff-only scoped active projection; simulated signed-service capture after role conversion; expired/other guest exclusion; operational ledger access and booking history restoration after removal. Full disposable upgrade/clean replay 27 SQL suites twice, existing 13 concurrency/recovery groups and paid journey passed, exit 0. Node endpoint test rejects extra identity/booking filters; 80 tests, lint and typecheck passed.

18.6–18.8 executed: invitation before signup, unread badge, read history, private preview wrong-recipient and stale inviter denial via account_transitions.sql; active booking acknowledgement required and captured order still reconciles in guest_roles.sql. 27 SQL suites twice, 13 existing concurrency/recovery groups and paid journey passed. 82 Node tests including role route matrix and preview/acknowledgement validation, lint/typecheck/build passed. Chrome at 375/1280px passed visitor navbar, owner home redirect, guest notification/booking warning/acceptance, assigned staff dashboard, My Account read-only bookings, blocked guest search, revocation return home and Google registration return intent using simulated Auth/API. No horizontal overflow on invitation and staff account. Impeccable detector returned no findings.

18.9–18.12 executed: portfolio.sql asserts four-room weighted daily rate (one occupied of four), prior history unavailable, no cross-property or staff portfolio leakage, distinct upcoming booking across two rooms, assigned staff daily history and operational guest capacity. Occupancy unit tests cover exact 70%, 40%, below boundaries and zero capacity. Handler test rejects injected hotel filter. Full upgrade and clean replay 28 SQL suites twice, 13 concurrency/recovery groups and simulated paid guest journey, exit 0. 84 Node tests, lint/typecheck/build passed. Chrome at 375/1280 passed owner homepage (three card colors and single View all, Add hotel navbar button), owner list/detail routes, staff assigned view and designation controls, Chart.js uniform line color (green, yellow, red; pixel sampled), six-month/one-year daily table points, guest and room capacity pies, no horizontal overflow. Impeccable detector returned no findings. Linked read-only db:lint passed with baseline warnings; migration list seven pending and role preflight zero blocking conflicts.

Chart revision: occupancy line uses rounded monotone cubic interpolation between exact daily data points; values, current-band color and unavailable-date gaps are unchanged. Build and simulated browser checks at 375/1280 passed (365 daily rows, correct last point, no canvas for all-unavailable history). Earlier jagged screenshot used deliberately varying synthetic test values only. Read-only linked Supabase aggregate confirmed 0 recorded arrivals and 0 completed overnight stays; historic chart remains unavailable until records exist. No hosted writes or deployment.


Deployment regression · Execute membership lifecycle as a standalone extended-protocol statement without an outer BEGIN. Expect success, followed by clean replay, conflict rejection and original membership preservation. Disposable port 55585 passed 28 SQL suites twice, 13 concurrency/recovery checks and the paid journey.


Navigation regression: `account_notifications.sql` checks two-hotel owner aggregate, read marking without losing read history, staff foreign-hotel and manager-only denial, personal guest notification and immediate membership revocation. Passed both upgrade and clean replay. Chrome synthetic fixtures passed 375/1280 owner list (four charts, exactly three nav links and Add hotel), staff dashboard (single column mobile, 60/40 desktop, neutral border), both alert filters and no Account role label; guest desktop navbar checked.
