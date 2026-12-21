# Decision record · 17 December 2026

## Agreed direction

**Phase 18 implemented locally, pending coordinated release:** the user requests exclusive guest, owner and staff roles, one active hotel per staff account, multiple hotels per owner, read-only staff personal active bookings, and portfolio/direct staff homepages. This would replace the earlier mixed-role account behavior below. See [exclusive account requirements](REQUIREMENTS.md#exclusive-marketplace-accounts-phase-18) and the [release checklist](phases/18-role-accounts/HOW_TO_TEST.md).

- Shared account, many property memberships, per-hotel team permissions. My hotels always precedes individual dashboard. This supersedes direct single-property entry and combined portfolio analytics.
- Self-registration publishes immediately when mandatory data is ready. Only draft, published and paused. Optional facilities, meals and policies earn 10% each above 70%. Defaults enable booking. Completion disappears permanently at 100%.
- India city and area search. Adults and child ages, flat room prices, multiple types and quantities at one hotel. One My bookings page with status filters.
- All sources count through actual check-in, including manually entered outside stays. Interactive physical-room calendar and separate rate overrides. In-app and test email alerts.
- Shared Razorpay test account, per-type advances, hotel-selected cancellation and confirmation. Manual mode collects payment before hotel review. No real payouts.
- After Phase 00 the user requested Phase 01 design previews with Impeccable. Preserve the existing mountain landscape, type and colour scheme. Atithi is the marketplace, Moi Achhin an individual hotel. Later phases require separate approval.

## Planning defaults for review

Recommend cheapest valid exact-count combination with optional explicit split. Use two-hour review, 30-minute holds, default timings, cancellation deadlines and role matrix described in [rules](BUSINESS_RULES.md) and [requirements](REQUIREMENTS.md). These are design defaults subject to review, not evidence of deployed behavior.

Booking.com's [group overview](https://www.youtube.com/watch?v=iAdh2DVnM80) and [property walkthrough](https://www.youtube.com/watch?v=1yjsatoFf2A) inform workspace separation. Its [search](https://developers.booking.com/demand/docs/accommodations/search-for-available-properties) and [allocation guidance](https://developers.booking.com/demand/docs/accommodations/v3.2/occupancy-allocation) support total party inputs and recommended combinations. [Expedia multi-room booking](https://developers.expediagroup.com/rapid/lodging/booking/multi-room-type) provides another mixed-occupancy reference. Atithi ranking and screens are local design choices. [Razorpay testing guidance](https://razorpay.com/blog/payment-gateway-testing/) informs provider verification.

## Deferred

Real payments, commissions, payouts, channel synchronization, maps, reviews, loyalty, automated dynamic pricing, international currencies, housekeeping, live chat, identity document images, drag-and-drop changes and stay repricing. Choose test mail provider before communications implementation. Confirm real property details and policies before production use.

18.4 implementation retains existing first-draft owner conversion milestone and Manager/Receptionist authorization bundles. Account-wide role transitions use a private transaction lock before hotel lock; known non-guest accounts cannot receive staff invitations. Guest booking guards and invitation acknowledgement were completed in subsequent Phase 18 steps.

Final 18.9–18.12 user direction: Chart.js daily line graphs for individual hotels and portfolio, 6-month and 1-year range options. Entire line changes color from current room occupancy at 70% and 40% thresholds. Individual hotel includes live guest and room capacity pies. Owner Add hotel appears on My hotels. Owner navbar contains My hotels, Notifications and My account. Occupancy colors apply to charts only; use neutral card borders. Historical capacity is estimated where activation history is unavailable; unobserved dates remain blank.
