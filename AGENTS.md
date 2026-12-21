# Engineering conventions

Use the caveman skill (full) for all replies and progress updates unless the user requests another style. Preserve technical accuracy and safety-critical details.

Use the impeccable skill for every UI or UX change, including layout, styling, navigation, interaction flows, accessibility, responsive behavior and user-facing copy. Preserve Atithi’s existing design unless the user requests a redesign.

Use the Motion AI Kit's `motion-animate` and `motion-docs` skills for animation and gesture work alongside impeccable. Consult the project's `motion` MCP server for current guidance. Use `motion/react` for React component animations and `motion` for imperative value animations. Respect `prefers-reduced-motion`, cancel animations on interruption and unmount, and keep motion localized to the interaction.

Read docs/REQUIREMENTS.md and docs/PROGRESS.md before changing the project. Implement only the approved phase. Every phase ends with a review and explicit approval before the next starts.

## Marketplace V2

- Before V2 work read docs/v2/README.md, HANDOVER.md, PROGRESS.md, REQUIREMENTS.md, IMPLEMENTATION_PLAN.md and DECISIONS.md in docs/v2/, then the active phase records and relevant technical guides. V1 documents describe the baseline. Use V2 requirements for approved changes and preserve existing data and unaffected functionality.
- Check the phase number and explicit user approval against the review record. A planned phase, passing checks or a request for revisions does not authorize the next phase. Stop at review until the user explicitly approves progression. Resolve conflicting records before implementation.
- During work record changes, test cases, reproduction steps, failures and recovery in the active phase directory. Keep V2 progress current. Before pausing or handing off, update HANDOVER.md with remaining work, checks and approval status. Never record secrets or real guest details.
- For V2 authorize each hotel operation using verified identity and server-managed property membership. Keep platform privileges separate. No global hotel access from a property role.

## Shared conventions

- Keep routes and presentation in src, API handlers in supabase/functions and database changes in versioned SQL migrations. Use React Router for navigation and TanStack Query for server state. Render accessible loading, empty and error states on small screens first.
- Keep the browser limited to public configuration, Supabase Auth and Edge Function calls. Validate inputs on the server, authenticate each protected request and scope reads and writes to the caller. Trust verified identities and server-managed allow-lists for roles.
- Use PostgreSQL constraints and transactions for room conflicts and state transitions. Store money as exact rupees with two decimal places, convert to integer paise at the payment boundary, compute totals on the server and keep operational configuration out of UI code.
- Keep reproducible, synthetic fixtures in supabase/seed.sql. Add forward migrations for schema changes. Use only test payments and server-side secrets.
- Use a local or dedicated disposable development database for tests. Run npm test, npm run lint, npm run typecheck, npm run build, npm run db:lint and npm run db:test at phase gates. Record successes, failures and blockers accurately.
- Maintain README.md, .env.example, requirements and progress together as setup or behavior changes.
