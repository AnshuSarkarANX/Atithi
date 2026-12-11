# Atithi requirements and implementation plan

Moi Achhin Hotel & Lodging in Tenga, Arunachal Pradesh needs a single record of inquiries, room reservations and advance payments. The prototype uses dummy guests and Razorpay Test Mode throughout.

## People and access

- Guests search rooms, view property details, select meals, submit special requirements, reserve a room, pay an advance, view their bookings and send inquiries.
- Phase 4 allows guests to search without signing in. Search results and property details preserve the dates and guest count in the URL. The property page shows room capacity, nightly rates and active per-serving meal prices from availability.
- The guest homepage uses an illustrative mountain landscape. Guest and account pages share the hotel identity, navigation and visual styling across mobile and desktop.
- On mobile, the navigation links open from a menu button on guest and account pages.
- Room selection, reservations, communications and inventory use responsive layouts consistent with the guest homepage, while retaining their existing actions and role access.
- Room search shows the tax-inclusive nightly rate and the room total for the selected nights. **Select room** opens the room for any role. Guests can choose up to one dish per breakfast, lunch and dinner category for a stay date and repeat a day's menu across the stay with date-specific changes. Meal dates include check-in and end before checkout. The schedule survives reload and Google sign-in, appears in the inquiry or booking, and supplies the quantities for the server quote.
- Owners enter an owner dashboard with navigation to notifications, inquiries, rooms, meals and room categories. Sign-out is in the Owner menu on desktop and the navigation menu on mobile. Owners and staff can browse availability. Personal booking, inquiry and reservation actions are guest-only in the interface. Opening a guest-only page with an owner or staff account returns to My account.
- Owners manage room inventory and meals, review bookings and payment records, approve or cancel bookings, and receive notifications.
- Room, meal and category edits open beneath the selected item in the owner inventory list, and that item's Edit button is hidden until the form is closed. While an existing item is being edited, other edit buttons for that same type remain unavailable until the edit is saved or canceled. Selecting an unavailable Edit button shows an explanation. Different item types can be edited independently while navigating inventory sections.
- Owners set meals to Available or Unavailable. Unavailable meals are excluded from guest availability and new quotes.
- Staff is a reserved role. New accounts start as guests. Only server-controlled allow-lists of verified email addresses can confer privileged roles.
- Phase 2 matches the current confirmed Auth email to a verified Google identity and a private allow-list entry. Role changes take effect on the next protected profile request. The account page supports signing out of the current browser session.
- Every protected endpoint validates the caller and authorizes the operation on the requested resource. Booking access is scoped to the guest's identity or an authorized owner.

## Guest communication

Guests, owners and staff see their own unread count in navigation. New notifications shows only unread items, five per page. Reading one updates the counter and moves the item into read-only history, paginated at 20 items. Both lists follow the same recipient and role access rules.

Brief, dismissible toast messages confirm completed inventory, inquiry, hold and sign-out actions. Form and request failures remain visible alongside their controls.

Guests can draft a question on the property site. Sending requires a confirmed account email matching a verified Google identity. An optional alternate contact email is guest-supplied information. Owners receive in-app notifications, can reply once and can resolve an inquiry. Guests can open their own inquiries, replies and notifications under My account. A transition from awaiting approval to confirmed creates one in-app confirmation per booking. Phase 7 can ship independently of the Phase 6 approval controls.

## Booking and payment rules

- Each room represents one physical unit. Check-in is inclusive and checkout exclusive in the property's local calendar. Back-to-back stays are allowed.
- The database must validate availability and create the reservation in one transaction, including for concurrent requests. Active holds occupy the same inventory as bookings awaiting approval and approved bookings.
- Unpaid holds expire automatically. The reservation path also reclaims expired holds so a delayed cleanup job cannot indefinitely block inventory.
- A signed-in guest reviews a server quote before placing a hold. The booking stores the guest name, account email, special requirements and a snapshot of the quoted room and meal prices. Replaying the same hold request returns the original booking, including its original expiry. An expired hold requires a new reservation request.
- Development holds last 30 minutes. Room and meal prices include tax. The quote counts room-nights and whole meal servings for the entire stay. Owners assign each physical room to one category. For each category they can enable online advance bookings and set the percentage of the total due upfront (0–100%, up to two decimal places). A guest can see a closed category's available rooms and contact the hotel. Enabled categories support 0% for a zero-advance quote. The server rounds the advance to the nearest paise and snapshots the category and rate on the hold.
- Server code reads configured prices and advance rules, calculates the quote and preserves the amounts used for payment reconciliation. The client supplies selections.
- Owners can add rooms and meal options, edit names, capacity and prices, and deactivate or reactivate items. Each physical room and each meal has a stable ID and code. Rates use decimal rupees per room-night or per serving. Store INR amounts to two decimal places, including historical booking rates. Convert the final amount to integer paise on the server when calling Razorpay.
- Availability accepts arrival today or later in Asia/Kolkata, a later checkout and a positive whole guest count. It returns active rooms that fit the whole party and active meal options. Confirmed stays and stays awaiting approval block their room. Cancelled stays free it.
- Verify the test payment signature on the server, bind it to the stored order, amount, currency and booking, and handle duplicate notifications idempotently. A verified payment moves a booking to owner review. Only owner approval confirms the booking.

## Delivery plan and approval gates

| Phase | Deliverable | Verification before requesting approval |
| --- | --- | --- |
| 1. Foundation | Initialize Vite, React, TypeScript, Tailwind, shadcn/ui configuration, Router and Query. Configure local Supabase, migrations, sample data and project documentation. | Build, lint, type-check, reset a disposable database, verify three rooms, meal options, two bookings, private access and disjoint stays. |
| 2. Identity | Google OAuth via Supabase Auth, guest profile provisioning, server-managed owner/staff email allow-lists, session handling and reusable Edge Function authorization. | Verify sign-in/out, guest default, verified allow-list matching, rejected/expired tokens and cross-guest denial. |
| 3. Inventory | Owner-only room and meal editing, configuration and date/capacity validation. Expose availability via an Edge Function. | Test authorization, invalid dates, capacity, inactive inventory, overlapping and adjacent stays. |
| 4. Guest website | Mobile-first search, results and property details through the inventory API. | Test mobile and desktop navigation, filters, loading, empty results and recovery from API errors. |
| 5. Reservations | Guest details, meals and special requirements, server quotes, atomic hold creation, idempotent retries, automatic expiry and own-booking views. | Race two requests for one room, retry a submission, test expired holds and attempt cross-guest access. Verify quote arithmetic and meal quantities. |
| 6. Advances and approval | Create test orders, verify payment on the server, persist payment history and reconcile callbacks. Supply focused owner review, approval and cancellation controls. | Exercise test success/failure, invalid signatures, duplicate and late callbacks, amount mismatches and owner-only actions. |
| 7. Communication | Persist inquiries, focused owner inquiry management, in-app notifications and booking confirmations tied to approval. | Trace inquiry receipt through resolution, verify recipient isolation and ensure repeated events produce one confirmation. |

At every gate run relevant tests, lint and type checking, record results and outstanding checks in PROGRESS.md, then wait for approval. A full owner dashboard, service requests, guest chat, reviews and other optional features are outside the seven phases.

For the existing hosted Phase 1 test project, preserve its records and verify the applied foundation with rollback-only SQL tests. Use a separate empty or disposable database for a clean reset and seed replay.

## Assumptions and decisions still needed

- Phase 1 uses a single property, INR pricing and local stay dates in Asia/Kolkata. Seed prices, capacities, room names and guest details are synthetic. A meal price represents one serving per person.
- Seed bookings are private historical fixtures with no sign-in accounts. Future guest-created bookings must be linked to the authenticated user's ID.
- Confirm real inventory, pricing, meal units and occupancy rules before using production rates. The owner sets each category's advance percentage. Confirm late-payment handling, cancellation/refund policy and owner approval timing before enabling their respective workflows.
- An authorized operator must supply approved role emails, Google OAuth configuration and Razorpay test credentials when those phases are approved.
