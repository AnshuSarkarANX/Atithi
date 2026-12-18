# Phase 02 · Reproduce the rehearsal

Run from the repository root with Node 22.18+ and npm. Use a separate scratch installation of the embedded server. No hosted credentials or Docker required. Windows example for a new installation:

```powershell
$scratch = Join-Path ([IO.Path]::GetTempPath()) ("atithi-pg-" + [guid]::NewGuid())
npm.cmd install --prefix $scratch --no-audit --no-fund embedded-postgres@19.0.0-beta.20 pg@8.23.1
node supabase/tests/rehearse-properties.mjs $scratch
```

The argument is the directory containing node_modules, not a database URL. Use a trusted installation and free loopback port 55472. Allow local child processes to start and stop. The harness uses a fresh random password and temporary cluster. No normal app dependency or .env change.

1. [Harness](../../../../supabase/tests/rehearse-properties.mjs) replays V1 with synthetic Auth tables, roles and a stub cron job. It skips the pg_cron installation migration. [Upgrade fixture](../../../../supabase/tests/fixtures/property-upgrade.sql) supplements the existing seed.
2. Check for “Upgrade and rollback passed” and original row counts. An intentionally broken category must produce SQLSTATE 23503 and roll back to the exact starting state.
3. Look for six passing suites on the upgraded data, then six after “Clean replay with seed applied twice”. Require process exit 0. The [property suite](../../../../supabase/tests/properties.sql) includes foreign hotel IDs, edited units and per-property code reuse.
4. For a full Supabase environment, repeat on an isolated PG17 development project with real Auth and cron before release. Apply schema before deploying the updated foundation-status adapter. Run the six [gate commands](../../TEST_PLAN.md) sequentially. After verifying the CLI link targets that migrated disposable project, additionally run `npx supabase db query --linked --file supabase/tests/properties.sql`. The standard db:test command runs the original five suites only.

Never reset or migrate the existing hosted project for rehearsal.
