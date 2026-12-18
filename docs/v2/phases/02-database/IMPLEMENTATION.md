# Phase 02 · Property isolation and migration · implementation

17 December 2026 · Added a forward property migration, V1 compatibility checks and a disposable upgrade harness. First rehearsal compared all original row values in nine relations, tested a failed upgrade and ran five baseline SQL suites on a clean seed replay. No hosted schema changes.

Final rehearsal passed all six SQL suites on both upgrade and fresh install. [Migration](../../../../supabase/migrations/20261217000100_property_foundation.sql) adds private properties, imported memberships, room types and booking allocations, composite relationships, scoped uniqueness and V1 RPC filters. New V1 room edits and booking writes maintain compatibility records through triggers. See [database notes](../../DATABASE.md) for transition constraints.

The [foundation-status adapter](../../../../supabase/functions/foundation-status/index.ts) now calls a service-only aggregate RPC. Response still contains rooms and meals counts. Deploy only after schema cutover. No new application configuration. Test dependencies stay external to the application. [Rehearsal instructions](HOW_TO_TEST.md).
