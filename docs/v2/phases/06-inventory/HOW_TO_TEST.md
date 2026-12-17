# Phase 06 · Room and meal inventory · how to test

1. Run npm test and follow the [standalone rehearsal](../02-database/HOW_TO_TEST.md). Expect ten SQL suites on each path plus the facilities race and overlapping-room race. The runner uses synthetic records and stops its disposable cluster.
2. For hosted verification use a dedicated disposable project and the [Phase 05 setup](../05-workspace/HOW_TO_TEST.md). Apply 20261217000500_property_inventory.sql and deploy property-inventory. Confirm room-photos is private. Start npm run dev. Use owner, manager and receptionist accounts with two published synthetic properties.
3. From My hotels open the first dashboard and Rooms and meals. Add Deluxe double, one queen bed, two guests, ₹1750.50 and 25% advance. Upload a supported test image via Photos. Confirm preview and removal, then re-add it.
4. Choose Add rooms, select the type, enter 101, 102 and floor 1. Save both. Edit 101 and enter Ground without saving. Add meal BF01, Masala omelette, Breakfast, ₹80.25, Active. Verify Ground is still in the open room form. Save room.
5. Attempt 103, 101. Verify neither is added and the draft stays open. Change to 103 and save. Repeat 101 in a second hotel. Expect success and isolated lists.
6. In a second tab change a dish price, then save the stale version from the first tab. Expect a conflict. Refresh, cancel and reopen. Verify inactive items remain editable and a published hotel keeps its last active room.
7. Verify manager writes and receptionist denial, including the direct URL. Test keyboard navigation, offline recovery, signed URL renewal and sign-out. Repeat at 390 and 1280 px. Discard only the isolated fixtures.
