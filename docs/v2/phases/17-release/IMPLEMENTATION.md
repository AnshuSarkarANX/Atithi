# Phase 17 · Integration and release review · implementation

Hotel detail routes set the browser tab title to the verified listing name after loading and restore the original page title on navigation away.

Meal and guest assignment revision. Shared GuestStepper supports hold-to-repeat in both search and room assignment. Single room uses the complete party automatically. Multiple-room steppers enforce one adult, available party and room-policy capacity, with individual age chips and sticky assignment status. Meal preference is explicitly chosen and saved with the draft. Yes offers available preset categories using the cheapest active dish per category. Custom grid groups by room type with an individual-room expansion and date overrides. No clears plans. Client normalizes servings from actual room occupancy and the configured hotel meal policy prices age bands consistently in both selection and checkout. Migration 20261220000100 adds an authorized, revision-checked child meal policy editor and server pricing validation.

Homepage and results share one date-range control with a two-month calendar, compact stacked mobile view, selected-range states, keyboard day navigation, Done and Cancel. Existing guest and date dialogs share anchored placement and body scroll locking. Guest summaries use single-line ellipsis, with the full party description on the control.

Form fields use a shared 1px green-grey focus outline with 1px offset, including guest and hotel workspace inputs, selects and textareas. Keyboard focus treatment for links and buttons remains visible.

Consolidated all 15 application stylesheets into `src/styles`. Updated application imports, font asset paths and the shadcn stylesheet configuration. Import order and CSS declarations preserved.

Hotel page revision. Search links open a new tab with a serialized return URL and room combination. HotelGallery uses Yet Another React Lightbox with thumbnails, keyboard and swipe navigation. Vite uses native responsive images and main-image fetch priority. HotelDates debounces availability and estimate queries, retains overlapping dated meals and daily plans, and commits dates and selected rooms only on confirmation. Guest assignments use age-specific controls and shared missing/excess count validation. Room-type totals are grouped. Home and results share a native anchored guest dialog with compact age selects. Destination is the results heading.

Search revision. Shared three stepper picker replaces editable room splits on home and results. Results show destination, compact dates, combination labels and a single See rooms action. Modal mobile filters retain desktop form behavior. Search uses a JSON array of child ages. Room types support optional age-based pricing and occupancy policies, editable by authorized owners and managers. Migration 20261218000200 adds policy validation and server-side quote pricing. Search, selection and checkout calculate the same group supplement. Old room types retain legacy capacity and prices until configured.

Ask the hotel now retrieves the signed-in guest’s booking by ID and displays the same hotel name as My bookings. The reference still links the draft and submitted question to the reservation.

18 December 2026 · Phase 17 authorized after acceptance of Phase 16.

Account revision. Centralized sign-out in My account for all roles. Replaced legacy notification links with marketplace alerts. Old unread and history URLs redirect to their marketplace equivalents. Preserved legacy inquiry access, stored records and hotel inbox boundaries.

Fixed keyboard focus loss in [Calendar](../../../../src/pages/Calendar.tsx). React now closes the native dialog during layout cleanup before detaching it. Chrome retest passed for Escape and Close at both viewport sizes. Existing styling preserved.

Added [paid journey rehearsal](../../../../supabase/tests/release.mjs) to the [disposable database runner](../../../../supabase/tests/rehearse-properties.mjs). One synthetic booking connects marketplace SQL, room selection, checkout, the actual payment handler, approval, front desk, dashboard, guest history and financial reporting. Identity and provider traffic are simulated. All new fixture writes roll back.

First retry hit the 45-second order lock. Test now checks PT409 in a savepoint and moves the disposable lock into the past before retry. Lint flagged an undeclared Request global. Qualified it with globalThis and reran lint successfully. No schema, production configuration or payment provider changes.
