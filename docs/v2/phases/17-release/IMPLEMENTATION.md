# Phase 17 · Integration and release review · implementation

Ask the hotel now retrieves the signed-in guest’s booking by ID and displays the same hotel name as My bookings. The reference still links the draft and submitted question to the reservation.

18 December 2026 · Phase 17 authorized after acceptance of Phase 16.

Account revision. Centralized sign-out in My account for all roles. Replaced legacy notification links with marketplace alerts. Old unread and history URLs redirect to their marketplace equivalents. Preserved legacy inquiry access, stored records and hotel inbox boundaries.

Fixed keyboard focus loss in [Calendar](../../../../src/pages/Calendar.tsx). React now closes the native dialog during layout cleanup before detaching it. Chrome retest passed for Escape and Close at both viewport sizes. Existing styling preserved.

Added [paid journey rehearsal](../../../../supabase/tests/release.mjs) to the [disposable database runner](../../../../supabase/tests/rehearse-properties.mjs). One synthetic booking connects marketplace SQL, room selection, checkout, the actual payment handler, approval, front desk, dashboard, guest history and financial reporting. Identity and provider traffic are simulated. All new fixture writes roll back.

First retry hit the 45-second order lock. Test now checks PT409 in a savepoint and moves the disposable lock into the past before retry. Lint flagged an undeclared Request global. Qualified it with globalThis and reran lint successfully. No schema, production configuration or payment provider changes.
