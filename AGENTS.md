# Engineering conventions

Read docs/REQUIREMENTS.md and docs/PROGRESS.md before changing the project. Implement only the approved phase. Every phase ends with a review and explicit approval before the next starts.

- Keep routes and presentation in src, API handlers in supabase/functions and database changes in versioned SQL migrations. Use React Router for navigation and TanStack Query for server state. Render accessible loading, empty and error states on small screens first.
- Keep the browser limited to public configuration, Supabase Auth and Edge Function calls. Validate inputs on the server, authenticate each protected request and scope reads and writes to the caller. Trust verified identities and server-managed allow-lists for roles.
- Use PostgreSQL constraints and transactions for room conflicts and state transitions. Store money as exact rupees with two decimal places, convert to integer paise at the payment boundary, compute totals on the server and keep operational configuration out of UI code.
- Keep reproducible, synthetic fixtures in supabase/seed.sql. Add forward migrations for schema changes. Use only test payments and server-side secrets.
- Use a local or dedicated disposable development database for tests. Run npm test, npm run lint, npm run typecheck, npm run build, npm run db:lint and npm run db:test at phase gates. Record successes, failures and blockers accurately.
- Maintain README.md, .env.example, requirements and progress together as setup or behavior changes.
