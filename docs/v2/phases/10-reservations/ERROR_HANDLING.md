# Phase 10 · Quotes, holds and My bookings · error handling

- Invalid details, selections or servings fail validation. Correct fields and request a fresh quote. The guest form retains values while mounted. Sign-in restoration covers rooms and menus.
- Unverified accounts cannot quote. Caller-scoped reads hide foreign references. Signed-out guests can return through Google sign-in.
- A changed price, menu, policy, property state or unavailable room aborts the transaction. Review again or edit rooms. Never silently substitute another room type.
- For uncertain responses, retry the identical request. The same guest, key and payload recover the original reference and deadline, even after a hotel pause. Changed input under a used key returns conflict. After navigation check My bookings before submitting again.
- Expiry reads use server time. The scheduled job clears stale allocations. New writes reclaim expired conflicts even when cleanup lags. RPC failures return safe messages. Do not log tokens, guest details or request bodies.
- Browser test initially lacked the pinned Chromium executable. Reran with installed Chrome. All final local flows passed. Google OAuth itself remains untested.
