# Phase 15 · Inquiries and notifications · implementation

17 December 2026 · Phase 14 accepted. Phase 15 authorized.

- Hotel listing and marketplace booking links open /ask. Keep drafts in tab storage by account and target. Carry visitor draft through Google sign-in for review. Sending uses verified account identity. Optional alternate email stays labelled unverified and never becomes a delivery address.
- Guest routes /account/messages and /account/alerts preserve original V1 URLs. Individual dashboard links to /partner/:propertyId/inquiries and /partner/:propertyId/notifications. Owner, manager or receptionist can answer once and resolve. Property and recipient checks apply to history, counters, read actions and details.
- Open a notification to mark it read and follow its inquiry or booking. Booking links open filtered My bookings or front desk. History links are read-only. Show five unread items or 20 historical items per page. Poll every 30 seconds and invalidate after changes.
- Guest receives booking request, payment capture, decision, cancellation, expiry and refund updates. Payment, refund and approval alerts go to decision-makers. Confirmations, declines, cancellations, approval expiry and tomorrow’s arrivals reach the hotel team. The worker adds a reminder during the final 30 minutes of an approval window.
- Updated communications Edge handler, React routes and private schema. [Database notes](../../DATABASE.md) cover deployment and job. Local only. To roll back restore previous browser and communications versions. If deployed, pause the test cron job and disable the booking_alerts trigger under database change control. Preserve threads and delivery records.
