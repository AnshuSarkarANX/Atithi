# Phase 09 · Hotel details and meals · implementation

17 December 2026 · Search links to /hotels/:slug and preserves filters, party and dates. Direct visits default to two adults, one room and one night starting today in India. The page shows a gallery, directions, contact, facilities, policies and room comparison.

Each requested room has its own editable assignment. The first visit uses the server recommendation. Restore recommended rooms keeps each room's menu. Tab session storage keeps edits by hotel and search. The shared meal picker now explains invalid dates.

The public hotel-selection function uses a service-only database read. GET returns public room types and signed photos. POST validates choices against fresh inventory and computes exact stay and meal prices, rounding advance per room. Review rechecks the estimate. No reservation, hold, payment or deployment.

[Verification](HOW_TO_TEST.md) · [Recovery](ERROR_HANDLING.md)
