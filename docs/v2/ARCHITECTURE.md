# Proposed architecture

## Existing foundation

Retain Vite, React, TypeScript, React Router, TanStack Query, Tailwind, Sonner, Supabase Auth with Google PKCE, Edge Functions and PostgreSQL. Reuse calendar helpers, INR presentation, menu scheduling, mobile dismissal, inline edits, request keys, hold cleanup and existing tests. Adapt global roles, single-room assumptions, notification routing and property-specific branding. V1 remains operational until each replacement passes review.

## Planned surfaces

| Surface | Routes and responsibilities |
|---|---|
| Guest | /, /search, /hotels/:slug, /checkout, /account/bookings, /ask, /account/messages and /account/alerts. Legacy /account/inquiries and /account/notifications remain available |
| Partner entry | /partner lists authorized hotels, /partner/register starts or resumes registration |
| Hotel | /partner/:propertyId with dashboard, calendar, reservations, front-desk, guests, rooms, rates, meals, inquiries, notifications, payments, reports, settings and team sections |
| Platform | /admin with properties, users, locations, payments and operational reports |

Retain compatible V1 deep links by resolving Moi Achhin and preserving valid stay parameters. Never infer authorization from route or last selection.

## Planned interfaces

- Public search accepts destination, stay, adults, child ages, room count, optional room allocation, filters, order and page. Return one result per property with proposed type quantities, party split, stay price and terms. Hotel details refresh current offers. Never expose guest data or internal unit IDs publicly.
- Protected profile returns personal identity and allowed memberships. Property requests include property ID. Edge Functions verify bearer identity and input, then database operations recheck current membership, capability and resource ownership. Scope cache keys to identity, hotel and filters. Clear private state on sign-out, revocation or account changes.
- Quote accepts property, type selections, per-room guests and menus. Server returns version, breakdown, advance and policies. Hold accepts reviewed version and unique request key. Revalidate and allocate atomically. Booking list accepts caller-scoped filters and pagination. Never trust browser totals.
- Front-desk commands identify property, booking and allocated room. Validate lifecycle transition under lock. Calendar reads room rows and dated spans. Dashboard reads current snapshot plus selected range. Invalidate affected queries after each write.
- Use private server credentials for storage authorization, payment processing and email. Serve only approved listing photos publicly. Persist provider events, work queue and delivery outcomes. Schedule hold expiry, approval timeouts and reconciliation. No service secrets in browser.
- Send in-app and test email alerts for requests, captures, decisions, cancellations, refunds and upcoming arrivals. Notify responsible hotel decision-makers of deadlines. Route inquiry notifications to relevant team and replies to sender. Deduplicate on business event and recipient.

See [schema plan](DATABASE.md) and [recovery](ERROR_HANDLING.md).
