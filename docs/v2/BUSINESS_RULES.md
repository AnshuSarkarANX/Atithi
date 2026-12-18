# Business rules

## Listing readiness

| State | Partner view | Public effect |
|---|---|---|
| Draft | Missing requirements and Continue registration | No search, public details or reservations |
| Published | Operational statistics and View dashboard | Searchable for matching available inventory |
| Paused | Reason, existing operations and Resume listing when permitted | Hidden from search, direct link explains temporary closure, no new online holds |

Publication checks mandatory fields in [requirements](REQUIREMENTS.md). Preserve existing commitments, paid requests and front-desk access when paused. Platform pause requires platform clearance. Revalidate required information on resume. No other lifecycle states.

Mandatory completion earns 70%. Three independent, durable milestones each earn 10% once per hotel. Facilities require saved facilities or explicit none. Meals require a saved dish or explicit no meals. Policies require customization or explicit acceptance of defaults. Skipping does not count. Compute from distinct milestones, including those completed during onboarding. Editing, deleting or retrying never subtracts or duplicates credit. At 100% remove the dashboard card permanently and keep settings editable.

Skipped policies allow bookings with 0% advance, instant confirmation, flexible cancellation, 2 PM arrival and 11 AM departure IST. Show defaults before publication and checkout.

## Matching and pricing

- Use Asia/Kolkata dates, arrival today or later, departure strictly later. Include arrival night and exclude departure. A back-to-back stay may start on checkout day.
- Require at least one adult per room, ages 0–17 for children, everyone counting toward capacity, flat room rates. Honour exact allocations when supplied. Otherwise find cheapest valid allocation across exactly the requested number of distinct physical units of one property. Each unit must be free for every night. Prefer least unused capacity on equal totals, then stable type and unit IDs.
- Five adults and two rooms may fit 3+2, 4+1, 3+3 or 4+4 capacity. Two doubles fail. One five-person suite or three doubles cannot replace two rooms. Suggest alternative counts separately. Exclude online-closed options from bookable totals.
- Specific nightly override replaces base rate. Closures, maintenance, live holds, pending approval and confirmed or occupied stays remove affected availability. An expired hold releases inventory even before cleanup. Allocate all rooms in one transaction or none.
- Each room can have one dish per breakfast, lunch and dinner per overnight date, with positive whole servings. Repeat a menu and allow full dated overrides including an empty day. Exclude unavailable meals from new quotes.
- Tax-inclusive INR with two decimals. For each room sum nightly charges and its meals, multiply by that type's advance percent (0–100, two decimals), round to nearest paise and sum advances. ₹5,000 at 20% plus ₹8,000 at 25% yields ₹3,000 due now and ₹10,000 remaining. Freeze rates, policy, menus and totals on hold.

## Booking and refund decisions

1. A quote reserves nothing. A matching reviewed quote creates a 30-minute hold. Same request and payload return the same deadline. Changed payload or stale price requires new review.
2. Verify captured payment against stored order, booking, INR currency and amount. Zero advance skips provider calls. Instant mode confirms immediately. Review mode reserves inventory pending hotel decision for two hours from verified capture or zero-advance submission.
3. Approval confirms once. Decline, timeout or pending guest cancellation releases rooms and refunds captured advances in full. Late captures after expiry never resurrect inventory. Issue one full test refund. Keep refund state separate from reservation state.
4. For confirmed guest cancellations use the snapshot. Flexible refunds before midnight starting arrival day, moderate before 48 hours prior to check-in, strict before seven days prior, non-refundable retains advance. At or beyond cutoff retain advance. Hotel cancellation always refunds fully. Display the exact local deadline and refund amount before action.

## Occupancy

Count distinct checked-in physical rooms and actual people still checked in. Vacant means operational and unoccupied. Available additionally requires no conflicting allocation or block for requested nights. Current occupancy divides occupied by active, non-maintenance units. For ranges divide reserved room-nights by operational room-nights, using actual stays historically and confirmed or in-house allocations for forecasts. Show pending and unpaid separately. Display unavailable when denominator is zero.

Count expected arrivals and departures by booking, with room and guest counts separately. Keep remaining arrivals distinct from already checked-in parties. Group multiple rooms under one reference and track partial arrivals and departures per room. Label present guests as current even while viewing future dates. Never infer presence solely from dates.
