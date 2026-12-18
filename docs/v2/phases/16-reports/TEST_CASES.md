# Phase 16 · Reports and platform operations · test cases

| Scenario | Observed result | Evidence |
|---|---|---|
| 16-01 Ledger and CSV | ₹250.25 advance offset by equal refund. ₹501.50 cash, ₹2,500.01 due. Export and report matched. Actual downloaded CSV also matched separate browser fixture. | operations.sql, Chrome |
| Provider simulation | Nine arrivals, ₹10,675.07 captured, ₹9,150.06 refunded, ₹1,525.01 retained. Repeated failed payment counted once. | payments.sql, operations.sql |
| Nightly performance | Two-night ₹3,001.51 offline stay rounds to ₹1,500.76 ADR. Historical third overstay night adds no unpriced revenue. | operations.sql |
| 16-02 Permissions | Receptionist export denied. Platform-only report denied. Hotel-only owner denied platform entry. Owner resume rejected until clearance and revalidation. | operations.sql, Chrome |
| Operator controls | Duplicate flag and dismissal, curated location insert and removal, account suspension and restoration, protected operator lockout prevention and failed refund requeue checked. | operations.sql |
| Retry and audit | Concurrent replay returns same result and one audit event. Existing refund ID retained. | rehearse-properties.mjs, operations.sql |
| Edge boundary | Reject invalid dates, forged actor and missing identity. Check permissions again for CSV. Escape spreadsheet formula and preserve paise. Signed failure event records attempt only. | operations.test.mjs, payments.test.mjs |
| Browser | Run report, inspect source mix, download four ledger rows, open one stay from directory, deny hotel-only account, pause and clear as operator, inspect audit. | Chrome 390 and 1280 px |

Live Supabase Auth, production-scale performance, real provider events and hosted suspension enforcement remain unverified.
