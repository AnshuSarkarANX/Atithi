# Phase 10 · Quotes, holds and My bookings · implementation

17 December 2026 · Phase 09 accepted. Phase 10 authorized.

- Hotel review opens /checkout with room choices and dates. A tab-scoped backup restores choices after Google sign-in. The contact form accepts name, Indian phone and optional requests. Verified email comes from Auth. Contact fields stay in memory until submission.
- The reservations handler validates the full party, room assignments and dated meals. It derives servings before calling atithi_checkout. The database prices available units, rounds advance per room and includes the guest, terms, rates and menus in the quote version.
- Quote creates no booking. Hold rechecks the version under a property lock. A guest-scoped request key serializes retries. All room allocations share the existing exclusion with V1 and maintenance. Live holds reduce search inventory. Expired holds stop blocking immediately.
- My bookings uses one newest-first list for both generations. Search and filters run on the caller’s returned rows. Pages show ten results. Date bounds include both check-in dates. Temporary zero-advance holds have a separate filter. Lookups reveal no unit IDs.
- Apply the [migration](../../../../supabase/migrations/20261217000900_reservations.sql) before redeploying reservations and client together. No new secrets. Keep the existing expiry job. For rollback revert the client and handler together, preserve committed records and use a forward database fix.

No hosted deployment. Phase 11 owns payment and confirmation including zero advance.
