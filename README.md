# Atithi

Role-account Phase 18 complete locally, including owner/staff daily occupancy dashboards. See the [Phase 18 release checklist](docs/v2/phases/18-role-accounts/HOW_TO_TEST.md) for the remaining deployment checks.

Frontend animation uses Motion. `npm ci` installs the runtime library. The project includes the free Motion AI Kit skills in `.agents/skills/` and the Motion MCP configuration in `.codex/config.toml`. Open a new Codex session and enable the project MCP server if prompted. See [Motion AI Kit setup](https://motion.dev/docs/ai-kit-install).

Meal selection revision requires migration `20261220000100_meal_policies.sql` after child room policies. Redeploy hotel-selection and property-inventory along with the updated Edge handlers. Configure hotel-level child meal pricing in Rooms and meals.

Hotel page revision uses Yet Another React Lightbox with the existing signed photo URLs. Run npm install to install dependencies from the lockfile. Redeploy hotel-selection, marketplace, reservations and property-rates with shared guest-assignment validation when releasing these frontend changes.

Search revision requires migration `20261218000200_child_policies.sql` and updated marketplace, hotel-selection, reservations, property-rates and property-inventory Edge Functions before deploying the frontend. Configure optional child prices in the hotel Rooms and meals editor.

The [V2 roadmap](docs/v2/IMPLEMENTATION_PLAN.md) tracks the transition to a hotel marketplace. Phase 02 adds a database migration and [disposable upgrade rehearsal](docs/v2/phases/02-database/HOW_TO_TEST.md). The V1 website continues to serve Moi Achhin. Apply the property migration before deploying the updated `foundation-status` function. No new application environment variables are required.

Atithi is the reservation prototype for Moi Achhin Hotel & Lodging in Tenga, Arunachal Pradesh. Guests can search for a stay and browse room and meal prices. The development catalogue includes three sample rooms, four meal options and two private historical bookings.

## Run the home page

Use Node.js 22.18 or newer and run `npm ci` from the repository root. Keep the existing `.env.local`. On a fresh checkout, copy [.env.example](.env.example) to `.env.local` and fill in the two public values for the test project.

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | HTTPS project URL from the Supabase dashboard |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public key beginning with `sb_publishable_` |

Run `npm run dev` and open the local URL printed by Vite. Restart Vite after editing the environment file. Choose check-in, checkout and guests, then select **Search rooms**. A room name opens its details and the property's active meal options. The results and property URLs preserve the stay across refreshes and shared links. **Property** on the home page opens today's one-night, one-guest view in the property calendar.

On mobile, use **Menu** in the navigation bar to open the available navigation links. Tap outside the menu or press Escape to close it.

Guest pages use the same two public environment values and the deployed `availability` Edge Function. The foundation connectivity check remains available at `/development`. The homepage uses an AI-generated illustrative mountain landscape, not a photograph of the property.

Room selection, reservation, account, inquiry, notification and inventory pages share the same visual design. Owner inventory remains a single page with room, meal and category forms.

Room results show the nightly rate and room total for the chosen dates. **Select room** opens its details. Pick a **Meal date**, then choose up to one dish each for breakfast, lunch and dinner. Skip any category or change its dish while keeping its serving count. Owners assign each dish a category in **Manage inventory**. **Use this menu for every day** replaces the stay's schedule with the selected day's meals and quantities. You can then change or clear individual dates. Meal dates run from arrival through the last overnight stay. The stay total includes the room and scheduled meals. Online-bookable rooms offer **Reserve this room**. For other rooms, **Ask about this stay** opens an editable inquiry with the room, dates, party size and meal schedule.

## Accounts and inventory

### V2 hotel access

After applying the foundation and team migrations and deploying `property-team`, open **My hotels** from the owner sidebar or **My hotels and invitations** from My account. The direct entry is `/partner`. Sign in with a verified Google account. Owners can invite a manager or receptionist, cancel pending invitations, change roles and remove access. Invitees open the same page with the matching account to accept or decline within seven days. Invitations are in-app only. This phase does not send email.

For [Phase 04 registration](docs/v2/phases/04-registration/HOW_TO_TEST.md), apply the registration migration and deploy property-registration in a dedicated test environment. The migration creates a private property-covers bucket. Open /partner/register or select Add hotel. Save a name-only draft, then use Manage listing to finish publication, pause or resume.

For [Phase 05 dashboards](docs/v2/phases/05-workspace/REVIEW.md), apply the workspace migration and redeploy both property-team and property-registration before using the new client. Select **View dashboard** from My hotels to switch hotels or complete missing optional sections. Scheduled counts use India time.

For [Phase 06 rooms and meals](docs/v2/phases/06-inventory/HOW_TO_TEST.md), apply the property inventory migration and deploy property-inventory. The migration creates the private room-photos bucket. From an eligible hotel dashboard, owners and managers can open **Rooms and meals** to manage types, numbered units and dishes.

For [Phase 07 pricing and matching](docs/v2/phases/07-availability/HOW_TO_TEST.md), apply 20261217000600_rates.sql after inventory and deploy property-rates. Open **Rates and availability** on the hotel dashboard to preview exact room combinations, set nightly prices, close a room type or schedule physical maintenance. All end dates are exclusive. Preview creates no holds.

For [Phase 08 public search](docs/v2/phases/08-marketplace/HOW_TO_TEST.md), apply 20261217000700_marketplace.sql and deploy marketplace after Phase 07. Atithi opens at / with search results at /search. The original hotel landing page is at /moi-achhin. Public results require published properties with active, online-enabled inventory. Popular destinations are editorial suggestions. Recently viewed properties use up to five hotel slugs stored locally in the browser. No Google sign-in needed for search.

For [Phase 09 hotel selection](docs/v2/phases/09-selection/HOW_TO_TEST.md), apply 20261217000800_selection.sql after Phase 08 and deploy hotel-selection. Choose See rooms from results. Review rechecks prices without holding rooms. No new environment variables required.

For [Phase 10 checkout](docs/v2/phases/10-reservations/HOW_TO_TEST.md), apply 20261217000900_reservations.sql after selection and redeploy reservations in an isolated V2 environment. Keep the existing expiry schedule enabled. Guest details and holds use /checkout. Both booking generations appear at /account/bookings. Holds expire automatically. No payment or confirmation in this phase.

For [Phase 11 test advances](docs/v2/phases/11-payments/HOW_TO_TEST.md), apply 20261217001000_payments.sql after checkout. Deploy payments with test-only Edge secrets. Configure payment.captured webhooks, automatic capture and the scheduled reconciliation worker before testing. Zero advances skip Razorpay. My bookings handles payments and cancellation. Owners and managers review requests on each hotel dashboard.

For unseeded hosted projects use `npm run db:test -- --disposable <scratch-directory> 55484` with the [local test dependencies](docs/v2/phases/02-database/HOW_TO_TEST.md). This runs every SQL suite on upgrade and clean install, including concurrency checks. The default `npm run db:test` retains the linked rollback suite and requires the V1 seed fixtures.

For [Phase 16 reports and platform operations](docs/v2/phases/16-reports/HOW_TO_TEST.md), apply 20261218000100_operations.sql after messages. Deploy operations and redeploy every authenticated function using the shared verifier before updating the client. See [provisioning and rollout](docs/v2/DATABASE.md#phase-16-reports-and-platform-operations). Enable payment.failed alongside payment.captured on the existing test webhook for future failure counts.

For [Phase 15 inquiries and alerts](docs/v2/phases/15-communications/HOW_TO_TEST.md), apply 20261217001400_messages.sql after dashboard metrics and redeploy communications. Where pg_cron is present this schedules atithi-test-alerts once a minute. Test mail stays in a private database mailbox addressed to synthetic recipients. No SMTP credentials required.

For [Phase 14 dashboard metrics](docs/v2/phases/14-dashboards/HOW_TO_TEST.md), apply 20261217001300_metrics.sql after the calendar migration. Redeploy property-team before updating the browser. My hotels shows live counts. View dashboard opens the forecast for one hotel.

For [Phase 13 room calendar](docs/v2/phases/13-calendar/HOW_TO_TEST.md), apply 20261217001200_calendar.sql after Phase 12 and redeploy front-desk before the browser update. Open Room calendar from an individual hotel dashboard. No new secrets.

For [Phase 12 front desk](docs/v2/phases/12-front-desk/HOW_TO_TEST.md), apply 20261217001100_front_desk.sql after payments and deploy front-desk. Published and paused hotels expose Front desk on their individual dashboard. Uses existing Supabase Auth. No new secrets.

Select a hotel to view your access or manage its team. Use **Switch hotel** when more than one membership is available. These roles govern V2 team access. Existing V1 inventory and inquiries still use the original property's verified allow-list. See [Phase 03 setup and checks](docs/v2/phases/03-memberships/HOW_TO_TEST.md).

### Google accounts

From the home page, open **My account** and choose **Continue with Google**. Supabase Auth handles the PKCE exchange and restores the session on reload. The account page reads the role from the protected `account-profile` Edge Function. All roles sign out only from **My account** on desktop and mobile.

For a new test project, create a Google OAuth web client. Use `http://localhost:5173` as the development JavaScript origin and the Supabase provider's `https://<project-ref>.supabase.co/auth/v1/callback` as the Google redirect URI. Enable Google in the hosted project's Auth provider settings, enter the client ID and secret there, and add `http://localhost:5173/account` to the project's allowed redirect URLs. For Google's testing audience, add the test Gmail address under **Test users**. [Supabase Google OAuth guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

An Auth user receives a profile automatically. The default role is `guest`. A database operator can manage approved addresses in `atithi_private.role_allowlist` using the SQL editor. Store the email in lowercase and choose `owner` or `staff`. The role applies when the confirmed account email and verified Google identity email both match the entry. Deleting the entry restores guest access on the next profile request. Staff is reserved for future use.

### Inquiries and notifications

**My account** has one **Notifications** inbox at `/account/alerts`. Old notification bookmarks redirect to unread alerts or **Read history**. Legacy records remain stored separately. Hotel alerts remain scoped to each hotel.

Brief toast messages confirm completed actions such as inventory saves, inquiry replies, room holds and sign-out. Each toast can be dismissed with its close button.

Owner accounts open the dashboard from the home page after sign-in. The owner navigation links to notifications, inquiries, rooms, meals and categories, with **Browse property** available for checking guest-facing prices. Staff accounts can also browse prices. Personal bookings, guest inquiries and reservation forms appear in the guest interface.

On **Property**, choose **Ask the hotel**, write a question and optionally add another contact email. Continue with Google, review the question, then choose **Send inquiry**. The hotel sees the verified Google account email and the separately labeled contact address. Guests can revisit their questions and replies in **My account → My inquiries**.

Owners open **Inquiries** in the dashboard navigation to reply or mark an inquiry resolved. **Notifications** opens the related inquiry or confirmed booking. Delivery is in-app. A booking confirmation is created once when the booking moves from `awaiting_approval` to `confirmed`. The approval control belongs to Phase 6.

### Manage inventory

Sign in with an allow-listed owner account and open **Rooms**, **Meals** or **Categories** from the dashboard. Add rooms or meals with unique codes, change names and prices, update room capacity, or toggle a room's **Active** setting. Set each meal to **Available** or **Unavailable**. Unavailable meals are excluded from guest meal options and new quotes. Enter prices in rupees with up to two decimal places (for example, 1500.50). Owner access is verified on every catalogue read and save.

Editing a room, meal or category opens its form directly beneath that item in the list and removes that item's Edit button until the form is closed. Other edit buttons for the same type are unavailable until the edit is saved or canceled. Select an unavailable Edit button to see why. Drafts for different item types can remain open while switching inventory sections.

Public clients can request `GET /functions/v1/availability?check_in=YYYY-MM-DD&check_out=YYYY-MM-DD&guests=2` with the project's publishable key in the `apikey` header. Provide two ISO calendar dates and a whole guest count. Arrival may be today in Asia/Kolkata. Checkout must follow arrival. A successful response contains `rooms` with IDs, codes, names, capacities and nightly rates, and `meals` with IDs, codes, names and per-serving prices. An empty room list means the search found no match. Invalid input returns HTTP 400. Searching leaves inventory available to other guests.

### Guest reservations

Open a room from search results, choose **Reserve this room**, and sign in. Enter the guest name, optional special requirements and the total servings of each meal for the stay. **Review quote** shows the server's room and meal breakdown, total, advance and hold duration. **Hold room** creates the temporary reservation and opens **My bookings**, also available under **My account**. The signed-in account supplies the booking email. The hold deadline is shown in India Standard Time.

Under **Categories** in the owner navigation, add or edit a category. Select **Allow advance booking online**, enter an advance percentage from 0 to 100 and save. Use **Edit** beside each room to assign it to a category. Existing rooms start in **General**. Guests can browse available rooms in closed categories and contact the hotel to reserve them. Set an enabled category to 0% to offer a zero-advance quote.

The `reservations` function uses the 30-minute hold setting and the room category's current policy. The quote uses tax-inclusive room and meal prices in exact decimal INR. The advance is part of the total, rounded to the nearest paise. Category changes apply to new quotes. Existing holds keep their original amounts.

The migration enables Supabase Cron and schedules `atithi-expire-holds` every minute. Availability and the guest's booking view use the actual deadline, and the hold operation reclaims expired inventory before writing a new booking.

### Phase gate

Database checks use the CLI project link. The frontend uses the URL in `.env.local`. Both should point to the same dedicated test project. On a fresh checkout, run `npx supabase login`, then `npx supabase link --project-ref <test-project-ref>` with the reference from the project's dashboard. An already linked and authenticated checkout can run the gate directly.

Run the following commands in order. The hosted gate works without Docker.

```sh
npm test
npm run lint
npm run typecheck
npm run build
npm run db:lint
npm run db:test
```

Database lint checks the public and private application schemas. Five rollback-only SQL suites cover fixtures, identity, inventory, reservations and communications. The communications suite checks verified senders, owner replies and resolution, recipient isolation, role revocation and duplicate booking confirmations. Run the two database commands sequentially to avoid temporary CLI login conflicts. [Reservation SQL](supabase/tests/reservations.sql) · [Communication SQL](supabase/tests/communications.sql)

## Provision an empty hosted test project

For a new, empty test project, link the CLI to it first. Apply the versioned migration and synthetic fixtures, then deploy the function with server-side bundling.

```sh
npx supabase db push --linked --include-seed
npx supabase functions deploy foundation-status --use-api
npx supabase functions deploy account-profile --use-api
npx supabase functions deploy property-team --use-api
npx supabase functions deploy property-registration --use-api
npx supabase functions deploy property-inventory --use-api
npx supabase functions deploy property-rates --use-api
npx supabase functions deploy marketplace --use-api
npx supabase functions deploy hotel-selection --use-api
npx supabase functions deploy owner-inventory --use-api
npx supabase functions deploy availability --use-api
npx supabase functions deploy reservations --use-api
npx supabase functions deploy payments --use-api
npx supabase functions deploy front-desk --use-api
npx supabase functions deploy communications --use-api
npx supabase functions deploy operations --use-api
```

The existing hosted project is already provisioned. Its routine verification uses the six gate commands above.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/` | React Router pages, TanStack Query and the public Edge Function client |
| `supabase/functions/foundation-status/` | Public inventory count handler and its database adapter |
| `supabase/functions/account-profile/`, `supabase/functions/_shared/` | Caller-scoped profile lookup and reusable bearer-token and ownership checks |
| `supabase/functions/owner-inventory/`, `supabase/functions/availability/` | Owner catalogue reads and edits, and public date and capacity searches |
| `supabase/functions/reservations/` | Authenticated server quotes, hold creation and guest-scoped booking reads |
| `supabase/migrations/` | Versioned schema, access grants and the same-room overlap constraint |
| `supabase/seed.sql` | Reproducible synthetic inventory and historical bookings |
| `tests/`, `supabase/tests/` | Handler tests and rollback-only database checks |

Stay dates use the Asia/Kolkata calendar. Check-in is inclusive and checkout is exclusive. Rates are stored as exact decimal rupees. The inventory APIs return numeric `nightly_rate_inr` and `price_per_serving_inr` fields. The seven-phase plan and gate results are in [requirements](docs/REQUIREMENTS.md) and [progress](docs/PROGRESS.md).
