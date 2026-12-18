# Phase 12 · Front desk and guest stays · test cases

[Handler cases](../../../../tests/front-desk.test.mjs) · [SQL fixtures](../../../../supabase/tests/front_desk.sql) · [Concurrency](../../../../supabase/tests/rehearse-properties.mjs)

| Scenario | Expected and observed |
|---|---|
| Two rooms arriving separately | Actual people 0, 2, 3, 1, 0 across arrivals and departures. Unarrived room retains allocation |
| Walk-ins | Immediate presence. Two concurrent requests yield one complete booking and one conflict |
| Phone and external | Confirm before arrival. No-show releases chosen rooms. All absent gives no-show booking |
| Settlement | ₹3,000.25 total less ₹2,000.15 receipt leaves ₹1,000.10. Retry stays unchanged. Overpayment denied |
| Competing receipts | One of two full payments accepted, zero due |
| Exception | Receptionist refused. Manager reason retained and later UPI receipt accepted |
| Overdue | Past checkout with open visit flagged. Counts remain until departure |
| Access | Anonymous call, unauthorized hotel, revoked membership and browser RPC denied |
| Input | Duplicate units, forged totals and role, malformed dates, invalid headcounts and precision rejected |
| Chrome | Both widths passed phone booking, partial arrivals, cash receipt, final checkout and empty search recovery with no horizontal overflow |

Chrome used built app, simulated Auth and local handler with disposable PostgreSQL. Hosted integration and full keyboard pass pending. See [reproduction](HOW_TO_TEST.md).

[Room journey](../../../../supabase/tests/room_journey.sql) passed four hosted paths covering instant and approval modes with and without advance. Five adults split 3+2, two nights and one dinner cost ₹7,100.02. At 25% advance the quote required ₹1,775.01. Wrong amount rejected, duplicated capture recorded once. Inventory blocked through checkout and available for adjacent nights. Local Phase 12 added online guest arrival counts 3 then 5, full cash settlement and guest-visible zero outstanding. 29 targeted Node tests and seven concurrency checks passed.
