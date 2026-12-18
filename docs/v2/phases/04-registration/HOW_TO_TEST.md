# Phase 04 · Hotel registration · how to test

1. Follow the [standalone database instructions](../02-database/HOW_TO_TEST.md). Expect eight SQL suites on each path. Run npm test for the [HTTP cases](../../../../tests/registration.test.mjs).
2. For real integration use an isolated Supabase test project with the [Phase 03 setup](../03-memberships/HOW_TO_TEST.md), registration migration and property-registration function. Confirm property-covers is private. Start npm run dev and sign in with a verified Google test account.
3. Open /partner/register, enter only a hotel name and save draft. Reload or use My hotels → Manage listing. Check missing requirements and disabled publication.
4. Fill hotel type, description, 10-digit phone, address, locality, city, district, state and six-digit PIN. Enter Double, 101, capacity 2 and ₹1500.75. Save without a photo, then add a JPEG up to 4 MB. Confirm the missing cover warning clears.
5. Skip optional details and review the defaults. Publish, confirm pause, reload and resume. Confirm one room remains. Repeat with a second hotel, facilities, breakfast and 25% advance. Check the first hotel stays unchanged.
6. Repeat with explicit no facilities, no meals and accepted default policies. Try a manager account on the owner URL, concurrent tabs and an invalid file. Check [expected recovery](ERROR_HANDLING.md).
