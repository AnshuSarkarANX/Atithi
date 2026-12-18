# Phase 06 · Room and meal inventory · implementation

17 December 2026 · Phase 05 accepted. User requested Phase 06.

- Added Rooms and meals at /partner/:propertyId/inventory. Owners and managers enter from a published or paused hotel's dashboard. Drafts use registration. Existing V1 controls remain available. Manage listing now links to the current inventory after publication.
- The new property-inventory Edge Function verifies every session, validates permitted fields and serves short-lived photo links. The service-only atithi_property_inventory RPC checks active membership and hotel status. Each write locks the property, validates item versions and returns the scoped inventory.
- Room types include bed layout, capacity, tax-inclusive base rate and advance. Zero means no deposit. Blank disables advance booking. Edits propagate through the composite room reference. Editing a shared legacy category separates the selected type's policy. Choose a distinct type name for imported types with the same label.
- Numbered units have a floor, type and active flag. Batch additions share a floor and type. Occupied future allocations and valid holds protect room numbers, assignments and capacity. Pause before disabling a published hotel's last room.
- Add and edit breakfast, lunch and dinner dishes, prices and availability. The first meal save credits the existing milestone once. Existing booking snapshots remain unchanged.
- Independent inline forms hold one draft per section on this page. Save and cancel affect their own section. Leaving the page discards unsaved edits. Gallery changes require the type form to be closed.
- Defaults selected for review are up to 100 numbers per batch and eight JPEG, PNG or WebP photos per type, each up to 4 MB. Images stay private. The UI refreshes every two minutes and signed links last five minutes.
- Local changes only. Apply the new migration after Phase 05 and deploy property-inventory with the shared photo helper. Rebuild the client. Roll back a client release by restoring the prior build and retaining the schema and saved data. Use forward migrations for database corrections. Phase 07 date rules remain outside this phase.
