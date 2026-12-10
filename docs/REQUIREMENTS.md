# Atithi requirements and implementation plan

Moi Achhin Hotel & Lodging in Tenga, Arunachal Pradesh needs a single record of inquiries, room reservations and advance payments. The prototype uses dummy guests and Razorpay Test Mode throughout.

## People and access

- Guests search rooms, view property details, select meals, submit special requirements, reserve a room, pay an advance, view their bookings and send inquiries.
- Owners manage room inventory and meals, review bookings and payment records, approve or cancel bookings, and receive notifications.
- Staff is a reserved role. New accounts start as guests. Only server-controlled allow-lists of verified email addresses can confer privileged roles.
- Every protected endpoint validates the caller and authorizes the operation on the requested resource. Booking access is scoped to the guest's identity or an authorized owner.

## Booking and payment rules

- Each room represents one physical unit. Check-in is inclusive and checkout exclusive in the property's local calendar. Back-to-back stays are allowed.
- The database must validate availability and create the reservation in one transaction, including for concurrent requests. Active holds occupy the same inventory as bookings awaiting approval and approved bookings.
- Unpaid holds expire automatically. The reservation path also reclaims expired holds so a delayed cleanup job cannot indefinitely block inventory.
- Server code reads configured prices and advance rules, calculates the quote and preserves the amounts used for payment reconciliation. The client supplies selections.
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

## Assumptions and decisions still needed

- Phase 1 uses a single property, INR amounts in integer paise and local stay dates in Asia/Kolkata. Seed prices, capacities, room names and guest details are synthetic. A meal price represents one serving per person.
- Seed bookings are private historical fixtures with no sign-in accounts. Future guest-created bookings must be linked to the authenticated user's ID.
- Confirm real inventory, pricing, meal units, occupancy rules and taxes before configuring guest quotes. Confirm hold duration, advance formula, rounding, late-payment handling, cancellation/refund policy and owner approval timing before enabling their respective workflows.
- An authorized operator must supply approved role emails, Google OAuth configuration and Razorpay test credentials when those phases are approved.
