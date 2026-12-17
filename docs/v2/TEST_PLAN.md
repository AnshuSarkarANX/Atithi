# Verification strategy

Before each gate confirm the CLI link and browser configuration refer to the intended dedicated development project. Never print credentials. Run sequentially from repository root.

```sh
npm test
npm run lint
npm run typecheck
npm run build
npm run db:lint
npm run db:test
```

Database commands use linked schemas and rollback-only suites. Do not run concurrently. Use a separate disposable database for migration replay, concurrency, destructive resets and synthetic seed validation. Record environment, command outcome, warnings, failures, retries and unresolved blockers. Never count unexecuted scenarios as passing.

## V2 coverage to build

Use three synthetic hotels, two owners, a shared manager, receptionist, unrelated guest and platform operator. Include repeated room numbers, mixed types, unavailable meals, adjacent stays, date overrides, maintenance and expired holds.

- Unit and API tests cover malformed requests, forged identities, role changes, per-room menus, rounding, dates, filtering and idempotency.
- Database tests cover cross-property references, isolation, migration fidelity, simultaneous claims, atomic multi-room failure, expiry races and read access after revocation.
- Browser checks at 390 and 1280 pixels cover keyboard access, mobile navigation, focus recovery, overflow, loading, empty, offline, error and retry paths. Distinguish mocks from integrated tests.
- Exercise real test-mode and simulated payment failure paths, duplicate callbacks, late capture, zero advances, two-hour timeout, exact cancellation cutoffs and refund retries. Use synthetic mail recipients only.
- Compare calendar, booking list and dashboard totals before and after partial arrivals, checkout, no-shows and reassignment. Verify one hotel never shows another's data.

Each [phase plan](IMPLEMENTATION_PLAN.md) links initial scenarios. Expand with exact fixtures, actions, expected and actual outcomes, evidence and cleanup. Review changes within same phase and repeat affected checks before requesting acceptance.
