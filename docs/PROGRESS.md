# Atithi progress

## Phase 1 · Foundation

**Ready for review on 10 December 2026.** The React/Vite foundation, Supabase schema, seed and public inventory-count function are in place. The gate ran against the existing hosted test project without Docker. The CLI project link matched the URL in the existing `.env.local`.

| Check | Result |
| --- | --- |
| `npm test` | Passed all 3 handler tests covering populated and empty inventory, database failure, preflight and unsupported methods. |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run build` | Passed. Vite transformed 127 modules and produced the production bundle. |
| `npm run db:lint` | Passed on the linked public schema with zero errors. An earlier concurrent run hit a temporary CLI login authentication failure (SQLSTATE 28P01). Running lint separately succeeded. |
| `npm run db:test` | Passed on the linked project. Verified 3 named room fixtures, 4 meal fixtures and 2 private dummy bookings. Checked RLS, browser-role privileges and the function's read access. The exclusion constraint rejected a one-night overlap and accepted arrival on checkout day. |
| Hosted function | A public client GET returned HTTP 200 with 3 active rooms and 4 active meal options. |
| Data preservation | A separate query after rollback found 3 rooms, 4 meal options, 2 fixture bookings and zero test rooms. |

The gate used Node.js 24.9.0, npm 11.6.0 and Supabase CLI 2.122.1. The pinned CLI now runs the SQL test file directly against the linked project. The hosted verification used existing data and rollback-only test writes. A clean database reset and seed replay were outside this run.

All six required commands passed. Phase 2 was subsequently approved.

## Phase 2 · Identity

The hosted test project has the identity migration, an active `account-profile` Edge Function and Google OAuth enabled. The account page uses PKCE, restores the session, reads the caller's role from the Edge Function and supports local sign-out. No operator email addresses were supplied or added. Privileged-role tests use transaction-scoped synthetic identities.

| Gate on 10 December 2026 | Result |
| --- | --- |
| `npm test` | Passed 8 tests. Covers the foundation handler and profile authorization, including simulated Auth rejection of an expired session, cross-guest denial before lookup, response scoping and dependency failures. |
| `npm run lint`, `npm run typecheck`, `npm run build` | All passed. Vite built 128 modules. |
| `npm run db:lint` | Passed on hosted schemas `public` and `atithi_private`. |
| `npm run db:test` | Both rollback-only suites passed. Verified profile provisioning, client privilege restrictions, guest defaults, owner/staff matching, unconfirmed and mismatched email handling, and immediate role revocation. Foundation fixtures and booking constraints also passed. |
| Hosted endpoint | Returned 204 for preflight and 401 for missing and invalid tokens. |
| Browser | Playwright verified home → account → Google, the retry control for a cancelled callback, and URL cleanup. Checked desktop (1280 × 800) and mobile (390 × 844). |
| Isolated browser session | With synthetic Auth and profile responses, the browser completed the PKCE exchange, sent the access token on the profile request, displayed the guest role after reload, signed out and stayed signed out on a second reload. |

The test account holder confirmed the live Google check worked. The Phase 2 gate is complete. The project owner subsequently approved starting Phase 3.

## Phase 3 · Inventory

**Implemented and ready for review on 10 December 2026.** The owner inventory editor is available through **My account → Manage inventory**. It supports adding and editing rooms and meal options, activation, capacity, integer paise pricing and an optional maximum stay length. The default stay limit is unset. The public availability endpoint searches current and future property-local dates. The migration and both new Edge Functions are deployed on the linked development project.

| Gate | Result |
| --- | --- |
| `npm test` | Passed all 13 handler tests, including five inventory tests covering request validation, authentication, response handling and empty results. |
| `npm run lint` | Passed after excluding a Git-ignored, generated modernization runtime. The initial run reported 18 errors in its generated hook. |
| `npm run typecheck` and `npm run build` | Passed. The production build transformed 130 modules. |
| `npm run db:lint` | Passed on the linked public and private application schemas. |
| `npm run db:test` | All three rollback-only suites passed. Inventory checks exercised owner writes, guest and staff denial, revocation, price and capacity changes, inactive rooms and meals, past dates, stay limits, both blocking booking statuses, cancellations and checkout-day turnover. |
| Hosted endpoints | Public search returned three rooms and four meals for a one-guest stay and zero rooms for 32,767 guests. A past arrival returned 400. Anonymous owner catalogue access returned 401. |
| Browser | Playwright exercised account navigation, room capacity editing, adding an inactive meal, saving stay settings, reload and guest denial at 1280 × 800 and 390 × 844. The browser used synthetic Auth and inventory responses. No operator address was supplied for a live owner session. |

### Rupee pricing revision

The owner editor and both inventory APIs now use rupees. A forward migration converted room rates, per-serving prices and the nightly rate recorded on each booking to PostgreSQL `numeric(10,2)`. Row counts and price checksums matched before and after conversion for all three rooms, four meals and two bookings in the linked development database.

The hosted availability endpoint returned ₹1,800.00 for Pine Twin and ₹150.00 for breakfast. On desktop and mobile, a synthetic owner session saved a ₹1,500.50 room rate and a ₹79.05 meal price, reopened the room at the same rate and rejected a three-decimal entry.

All six phase-gate commands passed again after the conversion, including the 13 handler tests and three rollback-only database suites.

Phase 4 was subsequently approved.

## Phase 4 · Guest website

**Ready for review.** The home page searches by check-in, checkout and guest count without sign-in. Room results link to property details, including capacity, nightly prices and meal prices per serving. Search and detail URLs retain the selected stay. Initial dates use the property calendar in Asia/Kolkata. The illustrated landscape represents the setting. The existing foundation diagnostic is at `/development`.

| Gate | Result |
| --- | --- |
| `npm test` | All 15 tests passed, including property-local midnight, year and leap-day boundaries, and invalid or ambiguous search URLs. |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed. Lint initially flagged a missing Node URLSearchParams import in the new test. The production build transformed 135 modules. |
| `npm run db:lint`, `npm run db:test` | Both passed on the linked development project. All three rollback-only suites completed. |
| Browser | Playwright checked the guest flow at 1536 × 1024 and 390 × 844, including date and party filters, property and account navigation, reload, empty results, loading, a stay-limit error and retry after a service failure. Controlled responses exercised the error states. Screenshots were checked for typography, illustration placement, search layout and mobile overflow. |
| Live inventory | An unsigned browser search reached the hosted availability function. Opening Pine Twin showed ₹1,800.00 per night and the active breakfast option. |

Phase 5 was subsequently approved.

## Phase 5 · Reservations

The reservation endpoint and migrations are deployed on the linked development project. Signed-in guests can supply their name, total meal servings and special requirements, review an exact INR quote, and submit a time-limited hold. My bookings shows the caller's stays and price snapshots. A quote alone leaves the room available. Existing booking fixtures retain their recorded rates and statuses.

| Check | Result |
| --- | --- |
| Unit, lint, type-check and build | All passed. The 17 tests cover authentication, request scoping and selection validation. |
| Database lint | Passed the error gate. The linter reported one warning for the implicit JSONB conversion of the empty meal list when initializing the quote. |
| Database tests | All four rollback-only suites passed. The reservation suite checked price changes between quote and submission, meal quantities, advance rounding, capacity, reuse of a request key, cross-guest reads, adjacent stays, expiry, reclaim and scheduled cleanup configuration. |
| Concurrent submissions | A temporary standalone PostgreSQL cluster replayed the application schema and seed with synthetic Auth tables. Two separate guest connections submitted the same room and dates. The test observed the second connection waiting on the first, then a conflict after the first committed. A replay returned the same booking ID. Exactly one hold remained. |
| Hosted endpoint and scheduler | Preflight returned 204 and anonymous GET and POST returned 401. The once-per-minute cron job was active and its latest run succeeded. |
| Browser | Synthetic signed-in browser tests passed at 1280 × 800 and 390 × 844. They covered empty bookings, property-to-reservation navigation, meal quantities, editing a reviewed quote, retrying a lost hold response with the identical key, booking details and the expired state. |

The initial tests used a 15-minute hold and a 25% example advance. The project owner subsequently chose a 30-minute development hold, tax-inclusive prices and owner-managed advances per room category.

### Room category settings

Owners can create and edit categories, enable online advance booking, set a percentage of the total stay price and assign rooms. Search shows each category's booking terms. The reservation transaction locks the category while pricing the stay. New requests use the current policy, stale quotes require review and an idempotent retry returns the original hold. The linked development migration put the existing rooms in General with online booking off, matching the previously unset property-wide rate.

All six gate commands passed, including 18 unit tests, four rollback-only SQL suites and database lint with zero warnings. Desktop and mobile browser checks used synthetic identity with an isolated PostgreSQL database. They verified a 12.5% advance of ₹225.00 on ₹1,800.00, room assignment, disabling the category and guest access through a direct reservation link. The hosted availability endpoint returned the expected General category and booking status for all three available rooms. Phase 6 still requires approval.

## Phase 7 · Communication

**Ready for review.** The project owner approved Phase 7 independently and retained Phase 6 payment and booking approval work. Guests can draft a question, sign in with Google and submit it for owner review. The database records the confirmed Google email and a separate optional contact email. Owners can reply once and mark the inquiry resolved. Guests can revisit the reply or open it from their in-app notifications.

| Check | Result |
| --- | --- |
| Unit tests, lint, typecheck and build | All passed, including 20 unit tests. |
| Database lint and tests | Clean lint on both application schemas. All five rollback-only SQL suites passed on the linked development project. Verified sender identity, retry behavior, cross-guest denial, owner revocation, read access and one confirmation for repeated approval transitions. |
| Development deployment | Applied the communications migration and deployed its Edge Function. Hosted preflight returned 204. Signed-out GET and POST returned 401. |
| Desktop and mobile | Playwright tested the local app at 1280 and 390 pixels wide, using synthetic Google sessions, the real communications handler and isolated PostgreSQL. Drafts survived a simulated OAuth redirect. Guest submission, owner receipt, both email labels, reply, resolution and opening the guest notification passed. No console errors or horizontal overflow observed. |

Booking confirmations were exercised with synthetic database transitions. End-to-end payment and owner approval verification belongs to Phase 6.

### Room and meal selection · 11 December 2026

Owners and staff can browse rates. The interface hides guest booking and inquiry actions for both roles and redirects guest-only URLs to My account. Guests can select a room, add or remove meals, adjust servings and see the updated stay total. Closed categories carry selections into an editable inquiry. Online-bookable categories carry them into the reservation quote.

All six gate commands passed, including 20 unit tests and five rollback-only SQL suites. The linked development availability endpoint returned correct three-night room totals for all three rooms. Desktop and mobile browser checks used synthetic guest, owner and staff accounts and signed-out browsing. They covered direct guest URLs, meal edits and reload, the quote payload and the closed-category inquiry with live availability. Google callback draft recovery and owner replies also passed at both viewport sizes.

### Daily meal schedules

The room action reads **Select room** for every role. Guests can select meals individually or add the day's full menu, repeat it across all nights and override individual dates. One serving is the initial quantity for each newly added meal. Checkout day is excluded. The calendar schedule travels with an inquiry or hold and is visible in quote review and booking details. Older bookings and reservation requests with aggregate meal quantities continue to work.

Deployed the reservation handler and booking-read migration to the linked development project. All six gate commands passed, including 21 unit tests and five rollback-only SQL suites. Tests covered an empty day overriding the daily menu, checkout exclusion, rejection of mismatched totals, stale quote rejection and schedule retrieval after a hold. Browser checks at 390 and 1280 pixels exercised menu changes, repeat and clear, total updates, and a dated inquiry using live availability.

### Meal categories

Guests now pick up to one dish for breakfast, lunch and dinner on each date, with an independent serving count for each choice. The owner inventory editor assigns each dish a category. The development migration classified all five existing dishes. Database checks reject two dishes from the same category on the same day and accept different choices on separate dates.

All six gate commands passed, including 22 unit tests and five rollback-only SQL suites. Mobile and desktop browser checks used live availability to verify switching dinner, keeping two servings, skipping lunch, repeating a menu, reloading and carrying dated choices into an inquiry.

### Recent notifications and history

Signed-in navigation shows an unread bubble across the guest site and account pages. Recent notifications shows five items. History shows all visible notifications, newest first, in pages of 20. The count uses the same recipient and owner-access rules as the inbox. Opening an unread item refreshes the count. Realtime delivery is deferred for the project owner.

The unread-count migration and communications function are deployed to development. All six gate commands passed, including 23 unit tests and five rollback-only database suites. Desktop and mobile browser checks with 25 synthetic notifications verified the recent list, both history pages, decrement on read and hiding the zero badge.

The updated New notifications page lists unread items, five per page. History lists read items, 20 per page. PostgreSQL filters by recipient, role and read status before paging. All six gate commands passed after deployment to development, including 24 unit tests and five rollback-only SQL suites. Synthetic guest, owner and staff browser sessions verified paging, moving an item into history and the unread badge.
