# Phase 13 · Occupancy calendar · test cases

17 December 2026 · Synthetic published hotel, verified receptionist and manager, three double rooms.

| Scenario | Expected and observed | Evidence |
|---|---|---|
| 13-01 | Room 101 moved to 102. Original freed, price retained, one event on replay, adjacent maintenance allowed. | calendar.sql |
| 13-02 | Second night blocked in 103. Conflict leaves 101 assigned. | calendar.sql |
| Access | Direct browser role, other hotel, inactive destination and 31 days rejected. | calendar.sql |
| Race | Maintenance and move compete on same night. One succeeds and one conflicts. Assignment matches winner. | rehearse-properties.mjs |
| Stale actions | Reject changed retry, stale source and outdated check-in. Arrival in 102 succeeds. Move after arrival denied. Completed history remains. | calendar.sql |
| Online | Held and pending rooms visible during simulated online journey. | room_journey.sql |
| Endpoint | Reject forged role, missing request, invalid date, duplicate room and bad expected room type. | front-desk.test.mjs |
| Browser | 390 and 1280 px move and verify destination, 14 and 30 days without page overflow. Mobile new stay preselection and Escape. Desktop maintenance and check-in. | [Browser review](REVIEW.md) |

Remaining manual checks include room-type filter across multiple types, physical touch scrolling, live OAuth and deployment.
