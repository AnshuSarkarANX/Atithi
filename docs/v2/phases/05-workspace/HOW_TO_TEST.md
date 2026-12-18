# Phase 05 · My hotels and property dashboard · how to test

1. Follow [standalone rehearsal](../02-database/HOW_TO_TEST.md). Expect nine SQL suites twice followed by a concurrent facilities save. Run npm test for endpoint checks.
2. In a disposable project follow [registration setup](../04-registration/HOW_TO_TEST.md), apply 20261217000400_workspace.sql and redeploy property-team and property-registration. Start npm run dev. Use verified synthetic accounts.
3. Publish one hotel without optional answers. Save a second name-only draft. Open /partner. Search by name and location, clear an empty result, check draft requirements and open the published dashboard. Switch to the draft and back.
4. From 70% choose Add facilities, explicitly select none and save. Expect 80%. Select no meals for 90%. Review and accept the default policies. Confirm the entire checklist disappears after saving and reloading. Check the second hotel independently.
5. Open the same missing section in two tabs before saving. Submit both and expect one save and one conflict. Recheck progress. Verify a receptionist can see the dashboard without owner controls. Revoke access and refresh.
6. Test pause and resume via Manage listing. Confirm the draft has no operational counts. Interrupt the network after loading, retry, and compare the IST snapshot. Test at 390 and 1280 px.
