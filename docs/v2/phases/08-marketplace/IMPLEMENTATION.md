# Phase 08 · Destination search · implementation

17 December 2026 · Phase 07 accepted. Phase 08 requested.

- Atithi now opens at / with a public search form and /search results. Retained the existing mountain image, forest colours, local typography and cream controls. Original Moi Achhin landing page remains at /moi-achhin. Existing /rooms, /property and /reserve routes continue working.
- Destination autocomplete combines ten curated Indian places with published locality, city and hotel names. District and state disambiguate choices. Arrow keys, Enter and Escape work with suggestions. The first five editorial choices appear on the homepage. Opening a breakdown stores up to five recent slugs on this device. Only still-published hotels appear when returning.
- The URL contains destination, selected hotel when applicable, dates, adults, rooms, ages, optional exact groups, applied filters, sort and page. Automatic allocation is the default. Manual group setup prepopulates up to 100 rooms at once.
- The public marketplace function validates requests, loads eligible candidates from the service-only RPC and reuses Phase 07 matching separately for each hotel. Rank by relevance then full-stay price or sort by price. Show ten exact offers per page. If none fit, return up to three alternatives separately with a new search action. Never substitute a different count silently.
- Filter tax-inclusive totals, property type, AC, Wi-Fi, parking, restaurant, active breakfast, free cancellation as of request time and instant confirmation. Free-text facilities use normalized common names. The breakfast filter indicates availability, without promising inclusion.
- Cards show the published cover when available, recommended split, room charges, total, advance, confirmation and cancellation deadline. On-demand breakdown includes balance. Search creates no hold. Hotel page and meal selection await Phase 09.
- No hosted changes. Apply migration then deploy marketplace and build the client. No new browser credentials. Roll back the client independently while retaining schema and records. Use forward corrections for database changes.
