# Phase 07 · Rates and room matching · review

17 December 2026 · Accepted. User explicitly requested Phase 08.

[Implementation](IMPLEMENTATION.md) · [How to test](HOW_TO_TEST.md) · [Cases](TEST_CASES.md) · [Recovery](ERROR_HANDLING.md)

[Mobile preview](rates-390.png) · [Desktop preview](rates-1280.png)

Five adults over two nights matched a triple plus double. The ₹7,000 base total became ₹7,300 with a one-night override and ₹1,825 advance. Maintenance removed the offer. Removing maintenance restored availability.

All six gates passed. npm test passed 42 cases, lint and typecheck passed and build retained its existing chunk-size warning. Linked db:lint and db:test covered V1 only. Disposable PostgreSQL 19 passed eleven SQL suites on both paths and three concurrent write tests. Chromium used synthetic identity. No hosted deployment. Hosted integration remains pending.

Phase 07 provides a protected hotel preview. Public search belongs to Phase 08. Preview does not reserve inventory.

[Progress](../../PROGRESS.md)
