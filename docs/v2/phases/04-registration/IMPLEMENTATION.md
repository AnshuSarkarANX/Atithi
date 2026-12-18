# Phase 04 · Hotel registration · implementation

17 December 2026 · Phase 03 accepted and Phase 04 authorized.

- Added List your property, Add hotel and owner-only Manage listing. Five steps cover property, location, first room and cover, optional details, and review. Save with a name, then reopen from My hotels. Retain the existing account shell and landscape styling.
- The property-registration function verifies the session, checks inputs and manages private photos. The registration migration creates the hotel, settings and first owner together. A stable draft ID supports retry. Later writes require the current revision and verified owner access.
- Publication creates one physical room and its category and optionally one dish in a transaction. Skipped policies resolve to instant confirmation, 0% advance, free cancellation before arrival day and 14:00/11:00 IST. Distinguish skipped sections from explicit none or accepted defaults.
- Pause blocks new V1 online reservations while preserving existing bookings. Resume rechecks eligibility without recreating inventory. Paused owners can correct profile and cover. Existing room and meal management continues separately.
- Local scope only. Profile percentage and durable milestones belong to Phase 05, inventory editors to 06 and destination search to 08. Custom terms are stored for later booking work.
