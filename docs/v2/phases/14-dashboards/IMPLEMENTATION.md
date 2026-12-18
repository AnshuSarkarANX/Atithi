# Phase 14 · Operational metrics · implementation

17 December 2026 · Phase 13 accepted. Phase 14 authorized.

- Existing My hotels and hotel dashboard share live occupancy, present guests, occupied and vacant operational rooms, remaining arrivals and departures, tomorrow’s arrivals, pending decisions and tonight’s reservations.
- Added period validation to property-team and a private SQL helper behind atithi_team. See [database notes](../../DATABASE.md). Request report for selected active or paused hotel only. No new endpoint, secrets or persisted guest exports.
- HotelWorkspace shows daily occupancy bars and total room nights. Default seven days. Both rolling presets include today. Custom dates include both ends, up to 366 days. Actual past nights use IST. Today and later use allocations. Unpaid holds and pending decisions stay separate.
- Expand groups for booking, room and guest counts. Follow a V2 reference to the filtered front desk. Legacy stays show as read-only. Outstanding V2 balances, present guests and tomorrow’s arrivals stay current across periods.
- PropertyTeam keys by account, hotel and dates. Refresh every 30 seconds and invalidate on inventory, maintenance, payments and desk changes. Preserve prior dates with a loading label during same-hotel transitions.
- Local only. To reverse, restore the prior client and Edge versions together. The additive database change supports the prior team request. No destructive rollback required.
