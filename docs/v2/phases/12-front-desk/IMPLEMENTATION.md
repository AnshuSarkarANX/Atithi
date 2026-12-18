# Phase 12 · Front desk and guest stays · implementation

17 December 2026 · User accepted Phase 11 and authorized Phase 12. Hosted payment checks deferred until app completion.

Open My hotels, View dashboard, Front desk. The new route /partner/:propertyId/front-desk supports owners, managers and receptionists. The 30-second refresh shows open room and guest counts. Filter V2 bookings by reference, guest, phone, room, source, status or exact arrival and departure dates.

- Walk-ins arrive immediately. Phone and external stays start confirmed. Choose available physical rooms, adults, children and agreed full-stay amounts in INR. One reference covers all rooms.
- Check in each arriving room separately. Record actual headcounts. Departure and no-show release only the chosen unit. Overdue rooms remain occupied until checkout. No automatic stay extensions or extra charges.
- Record cash, card, UPI and bank receipts manually. Final departure requires settlement or a recorded manager or owner exception. Exceptions leave balances collectible. The guest booking page shows updated outstanding amounts.
- Live counts use recorded visits on both hotel screens. V1 bookings still block dates and retain existing guest access. Staff desk actions cover V2 reservations. Calendar and reassignment belong to Phase 13.

[Database changes](../../../../supabase/migrations/20261217001100_front_desk.sql) · [Handler](../../../../supabase/functions/front-desk/handler.ts) · [Page](../../../../src/pages/FrontDesk.tsx)

Local only. Apply migration before deploying front-desk and the matching client. Roll back UI access first if needed. Preserve receipts and visits and use a forward migration for corrections.

Added [optional disposable test mode](../../../../supabase/tests/run-db-tests.mjs) for unseeded environments. Linked tests remain the default.
