# Phase 02 · Failure and recovery

- Treat SQLSTATE 23503 during backfill as an integrity failure. Roll back the whole migration, inspect missing category, property or booking references and correct source data before retrying. Never reassign an unknown relationship to bypass validation.
- Existing property-scoped inventory writes use no-data-found for unknown or inaccessible IDs. Foreign rooms cannot be quoted. Unavailable inquiry targets remain indistinguishable from missing ones. Integrity errors abort the write. No new client error surface.
- Deploy the new diagnostic RPC before its Edge Function. A missing RPC returns the existing generic unavailable response. Do not deploy the function alone.
- Preserve a recovery copy before any rollout. Verify original values, counts and ownership first. On post-commit failure stop rollout and use a reviewed forward correction. Avoid dropping keys or resetting shared data.
- Docker Desktop engine was unavailable. Used a loopback-only embedded cluster. First sandboxed run passed its SQL assertions but stalled while shutting down. Stopped the identified temporary server. Directory cleanup reported EBUSY. Subsequent runs with normal process permissions completed and cleaned up successfully. Never stop unrelated PostgreSQL instances.
- Standalone tests simulate Auth and scheduled-job metadata. They cannot establish real OAuth, scheduler execution, hosted migration compatibility or deployment readiness.
