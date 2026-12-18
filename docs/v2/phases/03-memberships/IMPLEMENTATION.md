# Phase 03 · Identity and team

17 December 2026 · User authorized Phase 03 after reviewing the migration. Implemented verified invitations and per-hotel roles locally. No hosted deployment.

- [Migration](../../../../supabase/migrations/20261217000200_property_team.sql) reconciles owner imports and derives current verified access. See [database boundaries](../../DATABASE.md). Property locks serialize invitation acceptance, role changes and revocation. Owners are protected from staff actions.
- [Edge handler](../../../../supabase/functions/property-team/handler.ts) verifies the session and validates exact request shapes. GET accepts an optional property_id. POST actions are invite, accept, decline, cancel, change_role and revoke. Supabase Auth supplies the identity. The browser never sets caller_id.
- [My hotels and Team](../../../../src/pages/PropertyTeam.tsx) use /partner and /partner/:propertyId/team. Hotel and account changes reset local form state. Account and owner navigation link to the chooser. OAuth restores allowed partner paths.
- [Client](../../../../src/api/team.ts) uses an abortable property-scoped read. Private queries are keyed by account and property, refreshed on focus, mutations and every 30 seconds while active, and discarded on unmount. Denials replace the cached roster. The server checks each request independently.
- Invitations appear in the recipient's account for seven days. No outgoing email, registration wizard, portfolio statistics or newly granted V1 inventory rights. No new environment values.
