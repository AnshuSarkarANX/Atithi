# Phase 05 · My hotels and property dashboard · implementation

17 December 2026 · Phase 04 accepted and Phase 05 explicitly requested.

- My hotels at /partner keeps invitations, Add hotel and team actions. Search authorized listings by hotel name or location. Each row shows the role, state, available photo and either missing requirements or scheduled activity.
- /partner/:propertyId/dashboard has a back link, hotel switcher, current status and controls. The query refreshes every 30 seconds and after writes. Counts use IST. Reserved tonight counts distinct confirmed rooms, arrivals and departures count scheduled confirmed booking rows. Pending decisions count awaiting approval separately. Actual check-ins, financial drill-downs and range forecasts remain later work.
- Published and paused profiles start at 70%. A saved facilities list or explicit none, one dish or explicit no meals and customized or explicitly accepted policies each add 10% once. At 100% the section disappears. Drafts show missing requirements instead.
- The migration backfills choices and existing meals. New registration saves credit milestones transactionally. After publication owners can finish missing sections without pausing or changing unrelated fields. Legacy category rates and advances remain intact. Staff can see progress and cannot modify owner registration.
- Retained forest, cream, landscape header and local type. Initial screenshots revealed repeated location text and native progress colours. Deduplicated matching city and locality and styled the bar.
