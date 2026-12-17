# Marketplace requirements

Atithi connects travellers with independently operated hotels in India. Every hotel has isolated inventory, operational records and permissions. One Google account can book as a guest and belong to multiple hotels with different roles.

## Guest experience

- Search without signing in by city, town, locality or hotel. Autocomplete a curated directory with district and state. Select dates, adults, child ages, room count and optionally a specific allocation. Preserve search, sorting and filters in the URL. Offer popular destinations and recently viewed properties. Phase 08 counts opening a stay breakdown as a view and remembers five hotel slugs on this device. Show other room counts or splits separately when there is no exact result.
- Show one card per matching hotel with cover image, location, amenities, recommended room split, total including tax, advance, cancellation terms and confirmation method. Filter by price, property type, AC, Wi-Fi, parking, restaurant, breakfast, free cancellation and instant confirmation. Sort by relevance then price, or ascending/descending stay total.
- Compare photographs, facilities, directions, contact details, bed arrangements, occupancy, rates and policies. Use mobile room cards, desktop comparisons and a visible selection summary. Guests choose types and quantities within one hotel. Keep physical assignments private.
- Support optional dated menus per room, name, phone, verified account email and special requirements. Restore selection through sign-in. Review server quote before holding inventory. Explain payment and confirmation separately.
- My bookings uses one paginated list, newest created first, with search by hotel or reference, date range, multi-select status and clear filters. Default to all statuses. Include awaiting payment, awaiting approval, confirmed, checked in, completed, cancelled, declined, expired and no-show. Details include reference, dates, rooms, meals, payment history, balance, terms, cancellation and inquiry actions.
- Keep inquiry drafts, verified sender and separate alternate contact, one owner/team reply and resolution. Maintain recipient-specific unread badges, five unread items per page and read history in pages of 20.

## Hotel onboarding and operations

- Allow self-registration with saved drafts and immediate publication. Require verified owner, property name, type, description, address, locality, city, district, state, PIN, contact, cover photo and at least one active priced physical room with type and capacity. Facilities, meals and custom policies are optional. Phase 04 supports saving a name-only draft and reopening it from My hotels. See [completion and lifecycle](BUSINESS_RULES.md).
- Every operator enters My hotels first, even with a single property. Include search, Add hotel, photo, name, location, status, occupancy, present guests, arrivals today and tomorrow, departures and pending decisions. Drafts show missing requirements. No combined analytics screen. Phase 05 shows confirmed room reservations and scheduled counts. Report actual presence only when check-in data exists. Phase 14 adds live operational metrics and range filters.
- Individual workspace has hotel switcher, back link, completion card, current counts, future trends, arrivals, departures, approvals, outstanding balance and filtered detail links. Refresh every 30 seconds and after changes. Support today, tomorrow, next 7/30 days and custom dates.
- Manage room types, physical numbers, floors, bulk additions, bed layouts, photos, active flags, rates, date overrides, closures and maintenance. Keep independent inline drafts by item type and explain unavailable edits. Phase 06 supports the room and dish catalogue per published or paused hotel. Phase 07 covers nightly overrides, closures, maintenance and an owner or manager preview for exact room combinations. End dates are exclusive. Guest destination search follows in Phase 08. Manage meals and kitchen totals by date, dish, room and special requirements.
- Reservations support reference, guest, phone and room lookup, source, status, arrival/departure filters, assignments, payment details and activity history. Record walk-ins, phone and external bookings manually. Check in and out per room, record actual counts, offline settlements, authorized outstanding amounts, no-shows and overdue departures.
- Calendar uses physical room rows and local date columns, sticky labels, horizontal scrolling, room-type filters, 7/14/30 days, custom dates and mobile day list. Distinguish available, held, pending, confirmed, checked in, maintenance and completed with labels and colour. Open booking details, create stays or blocks, move rooms and record arrivals/departures.
- Guest directory shows contact, current room, prior and future stays and balances within this property. Financial ledger separates advances, offline receipts, balances, failed payments and refunds. Report occupancy, forecast, source, room type, cancellations, no-shows, revenue, average daily rate and revenue per available room with date filters and authorized CSV export.

## Access and oversight

Use My hotels for personal memberships and invitations. Invitations expire after seven days and must be accepted by the verified Google account with the matching email. The owner can cancel invitations, change staff roles and revoke staff access. Owners cannot be removed or created through staff controls. Check property access on every request. Phase 03 exposes access and team controls only. Later phases supply the operational features below.

| Capability | Receptionist | Manager | Owner |
|---|---|---|---|
| Dashboard, calendar, stays, offline receipts, inquiries | Yes | Yes | Yes |
| Inventory, pricing, policies, approvals, refunds and reports | No | Yes | Yes |
| Invitations, role changes, revocation and owner pause/resume | No | No | Yes |

Only authorized managers or owners can waive immediate balance collection or cancel confirmed bookings. Platform operators separately manage listings, account access, duplicate reports, enforced pauses, location data, payment exceptions and marketplace statistics. Audit interventions. Separate hotel and platform privileges.

All screens support small displays, keyboard navigation, accessible status, loading, empty and retry states. Retain Atithi branding, locally bundled fonts and forest-green/cream styling. Use original designs inspired by the researched booking journey.
