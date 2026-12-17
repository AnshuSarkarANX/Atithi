# Phase 07 · Rates and room matching · how to test

1. Run npm test and the [disposable database rehearsal](../02-database/HOW_TO_TEST.md). Expect 11 suites twice plus three concurrent write tests. No hosted credentials required for the rehearsal.
2. For full integration follow the [Phase 06 setup](../06-inventory/HOW_TO_TEST.md) on a dedicated disposable Supabase project. Apply 20261217000600_rates.sql and deploy property-rates. Start npm run dev. Use a verified owner or manager for a published synthetic hotel.
3. Use exactly two active, online-enabled rooms. Set Double 101 to capacity 2 and ₹1,500. Set Triple 102 to capacity 3 and ₹2,000. Set each advance to 25%. Choose three consecutive future dates A, B and C.
4. Open Rates and availability. Enter A to C, five adults and two rooms. Check availability. Expect 3+2, ₹7,000 total and ₹1,750 advance. Apply Double at ₹1,800 from B to C. Recheck. Expect ₹7,300 total and ₹1,825 advance.
5. Block 102 for maintenance B to C. Recheck A to C and expect no match. Confirm A to B still works. Remove maintenance. Specify groups 4+1 and expect no match. Try 3+2 and expect ₹7,300 again.
6. Test two adults plus child age 6 in Triple and two adults in Double. Reject age 18 and groups without adults. Close Double for B to C. Verify the full stay disappears. Remove the closure and rate. Base pricing returns.
7. Try staff access and foreign identifiers. Recheck after role revocation, network loss, sign-out and concurrent rule changes. Verify 390 and 1280 px layouts. Discard only disposable test data.
