# Phase 09 · Hotel details and meals · how to test

Use a disposable V2 database through 20261217000800_selection.sql with marketplace and hotel-selection running. Start the site with npm run dev. No guest login needed.

1. Publish synthetic Pine Ridge Inn in Tenga with Wi-Fi, a cover, a Triple photo and one available unit each of Single, Double, Triple and Family. Set capacities 1–4, nightly rates ₹1,050, ₹1,500, ₹2,000 and ₹2,600 respectively, all with 25% advance. Add ₹100 dinner and ₹40 breakfast.
2. At 390 and 1280 px open `/search?q=Tenga&check_in=2027-02-03&check_out=2027-02-05&adults=5&rooms=2&wifi=1&sort=high`. Use two future nights if dates have passed. Choose See rooms. Check Triple + Double, 3+2, ₹7,000. Advance gallery to Triple.
3. Enter four adults in Triple. Expect a capacity warning. Set Room 2 to one adult. Choose Family and Single respectively. Expect ₹7,300.
4. Add one Room 1 dinner, repeat every day (₹7,500), then skip dinner on night two (₹7,400). Enter checkout date. Expect warning, previous date and meal plan retained.
5. Switch to Room 2. Add one breakfast on arrival. Reload and review. Expect ₹7,440 including meals, ₹1,860 advance and ₹5,580 balance. Back to results must preserve filters and sort.
6. Close the tab and dispose of the fixture database. Review creates no booking. See [cases](TEST_CASES.md).
