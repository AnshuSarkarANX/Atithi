# Phase 13 · Occupancy calendar · implementation

17 December 2026 · Phase 12 accepted. Phase 13 authorized.

- Added /partner/:propertyId/calendar to AccountPage, route allowlist, dashboard and front desk. Calendar.tsx uses the desk query namespace. Start on today in IST. Mobile defaults to one day, desktop to seven days. Both support 1, 7, 14 and 30 days, arbitrary start date, room type, sticky headers and horizontal scroll.
- Reuse NewStay with selected room and date, StayCard for check-in, checkout and receipts, and property-rates for manager or owner maintenance. Future stays default to phone. Native dialog supports Escape. Calendar checks every 30 seconds and refreshes on changes.
- The existing front-desk Edge Function verifies callers and validates calendar and move payloads. [Database notes](../../DATABASE.md) cover locking, authorization and migration order. New clients send expected room numbers for arrival and no-show. Old desk clients remain compatible.
- Completed visits appear as history. A same-day departure can share a cell with available inventory. Overdue visits remain visible through today. V1 booking spans remain read-only. Rates page manages block removal.
- Local only. To roll back, restore the prior browser and Edge versions together. Keep the additive function and audit records. Reverse individual moves through a newly validated move before check-in.
