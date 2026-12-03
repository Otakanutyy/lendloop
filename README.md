# LendLoop

[![CI](https://github.com/Otakanutyy/lendloop/actions/workflows/ci.yml/badge.svg)](https://github.com/Otakanutyy/lendloop/actions/workflows/ci.yml)

Borrow what you need. Lend what you don't.

- **Live app:** https://lendloop-production-ecad8c07.up.railway.app
- **Integration API reference (Swagger UI):** https://lendloop-production-ecad8c07.up.railway.app/api-docs
- **Docs MCP server, for AI agents:** `https://lendloop-production-ecad8c07.up.railway.app/mcp` (read-only, no sign-in). See [Docs MCP server](#docs-mcp-server).

LendLoop is a neighborhood tool-lending board. Neighbors list tools, ask to borrow each other's tools for a date range, and get notified and reminded by n8n workflows.

- **Stack:** Next.js 16 (App Router), TypeScript, Clerk, Convex, n8n 2.50 (self-hosted with Docker).
- **Roles:** `user` and `admin`. Every rule is enforced in Convex functions; the UI only hides buttons.
- **Automations (7 n8n workflows):** request and message notifications, daily overdue reminders with escalation to the lender and admins from day 7, day-before pick-up and return reminders, stale-request clean-up (nudge after 48 h, auto-close once the start date passes), a weekly admin summary that also flags schedules gone quiet, optional email through Resend, and an error workflow. Calls are signed in both directions, write-backs are idempotent, and failures are retried and shown to admins.
- **Beyond the brief:** listing photos (uploads, or credited Unsplash photos in the demo data, always cropped to 4:3 and never stretched), a booking calendar in the borrow form, messages between lender and borrower, ratings after a return that suggest Trusted Lenders to admins, neighborhoods with a Browse filter, and per-member email opt-in.

## Contents

- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Interface](#interface)
- [Security decisions](#security-decisions)
- [Data minimization](#data-minimization)
- [Reliability and error handling](#reliability-and-error-handling)
- [Integration API](#integration-api)
- [Docs MCP server](#docs-mcp-server)
- [Tests](#tests)
- [Running this in production](#running-this-in-production)
- [Project layout](#project-layout)

To deploy the app and n8n to Railway, follow [DEPLOY.md](DEPLOY.md).

## Run it locally

You need Node.js 22 or later (the Convex CLI requires it), Docker, a Clerk account, and a Convex account.

The fastest local setup runs Convex as a local deployment. Then Convex reaches n8n on `localhost`, and n8n reaches Convex through `host.docker.internal`. You need no tunnel.

1. Install dependencies.

	```bash
	npm install
	```

2. Set up Clerk.
	1. In the [Clerk dashboard](https://dashboard.clerk.com), create an application.
	2. Open the Convex integration page and activate it. This adds the `convex` audience to Clerk session tokens.
	3. Under **Sessions → Customize session token**, add the profile claims Convex reads. Without them, `ADMIN_EMAILS` cannot match anyone:

		```json
		{
			"aud": "convex",
			"name": "{{user.full_name}}",
			"email": "{{user.primary_email_address}}",
			"email_verified": "{{user.email_verified}}"
		}
		```

	4. Copy the **Frontend API URL**. It looks like `https://verb-noun-12.clerk.accounts.dev`.
	5. Copy `.env.local.example` to `.env.local` and fill in `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` from **API keys**.

3. Create a Convex deployment and keep the command running in its own terminal. It writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_URL` to `.env.local` and pushes the functions.

	```bash
	npx convex dev --configure new --dev-deployment local
	```

	To use a cloud dev deployment, run `npx convex dev` instead. Read [Using a cloud Convex deployment](#using-a-cloud-convex-deployment) for the extra step.

4. Generate two secrets. Run the command twice and keep both values.

	```bash
	npm run secret
	```

5. Set the Convex environment variables. Use the first secret for the events webhook and the second for the automation API.

	```bash
	npx convex env set CLERK_JWT_ISSUER_DOMAIN https://verb-noun-12.clerk.accounts.dev
	npx convex env set N8N_EVENTS_WEBHOOK_URL http://localhost:5678/webhook/lendloop/request-events
	npx convex env set N8N_EVENTS_WEBHOOK_SECRET <first secret>
	npx convex env set AUTOMATION_API_SECRET <second secret>
	npx convex env set ADMIN_EMAILS you@example.com
	```

6. Configure and start n8n. Copy `.env.example` to `.env`, then set `N8N_ENCRYPTION_KEY` (a third `npm run secret` value) and the two secrets from step 4.

	```bash
	docker compose up -d --build
	```

	On start, the container imports the credentials and the seven workflows, then publishes them. Open http://localhost:5678 and create the n8n owner account.

7. Start the app.

	```bash
	npm run dev
	```

	Open http://localhost:3000. Sign in with the email from `ADMIN_EMAILS` to get the admin role. Use a private window with a second account to play the borrower.

To run the overdue reminders immediately instead of waiting for 09:00 UTC, open **LendLoop · Overdue reminders** in n8n and select **Execute workflow**. You can also run it from the CLI:

```bash
docker compose exec -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=lendloopOverdueReminders
```

### Demo data

`npx convex run demo:seed` adds three neighborhoods, five demo neighbors (they can't sign in) and 17 listings, 15 with free Unsplash photos credited on each card, plus loan history and ratings. Demo requests are written directly, so nothing reaches n8n. `npx convex run demo:clear` removes it all.

### Email (optional)

Members switch email on in **Settings**. Convex keeps their address only while it's on, and n8n asks for it only when sending. Set `LENDLOOP_EMAIL_API_KEY` (a [Resend](https://resend.com) key) on the n8n container to turn sending on, and `LENDLOOP_EMAIL_FROM` to a sender on a domain verified in Resend. Without a sender, n8n uses Resend's test sender `onboarding@resend.dev`, which only delivers to the Resend account's own address; the email workflow drops those expected rejections instead of reporting them. `LENDLOOP_APP_URL` adds a link to each email. Without a key, email stays off and everything still arrives in the app. Each email uses the notification's `dedupeKey` as Resend's `Idempotency-Key`; rate limits, server and network errors get three more tries, and any other failure is reported on the Admin page.

### Making yourself an admin without ADMIN_EMAILS

`ADMIN_EMAILS` works only when the Clerk token carries a verified `email` claim. If yours does not, find your user ID in the Convex dashboard (**Data → users**) and run:

```bash
npx convex run users:setRole '{"userId":"<your users _id>","role":"admin"}'
```

`users:setRole` is an internal mutation. Only the Convex CLI or dashboard can call it.

### Using a cloud Convex deployment

A cloud deployment cannot reach `localhost`, so n8n needs a public URL:

1. Expose n8n, for example with `cloudflared tunnel --url http://localhost:5678`.
2. Set `N8N_EVENTS_WEBHOOK_URL` to `https://<tunnel host>/webhook/lendloop/request-events`.
3. In `.env`, set `LENDLOOP_CONVEX_SITE_URL` to `https://<deployment>.convex.site`, then run `docker compose up -d` again.

### Importing the workflows by hand

If you run n8n without the bundled image, import the files in `n8n/workflows/`. Then:

1. Create two credentials of type **JWT Auth** with key type **Passphrase** and algorithm **HS256**. Name them `LendLoop · Convex → n8n (JWT)` (secret: `N8N_EVENTS_WEBHOOK_SECRET`) and `LendLoop · n8n → Convex (JWT)` (secret: `AUTOMATION_API_SECRET`).
2. In each workflow, select the matching credential on the webhook and JWT nodes.
3. In every **Config** node, replace `https://YOUR-DEPLOYMENT.convex.site` with your Convex site URL.
4. Set **LendLoop · Error handler** as the error workflow of the other two workflows, then publish all three.

## Environment variables

### Next.js (`.env.local`)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | Convex client URL. `npx convex dev` writes it. |
| `CONVEX_DEPLOYMENT` | Deployment the Convex CLI pushes to. `npx convex dev` writes it. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (public). |

### Convex (`npx convex env set`)

| Variable | Purpose |
|---|---|
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL. Convex verifies Clerk tokens against it. |
| `N8N_EVENTS_WEBHOOK_URL` | Full URL of the n8n request-events webhook. When it is unset, events are marked `skipped`. |
| `N8N_EVENTS_WEBHOOK_SECRET` | Signs Convex → n8n tokens. At least 32 characters. |
| `AUTOMATION_API_SECRET` | Verifies n8n → Convex tokens. At least 32 characters. Different from the webhook secret. |
| `ADMIN_EMAILS` | Optional. Comma-separated emails that get the admin role on sign-in when Clerk marks the email as verified. `*` makes every member an admin (for demos and reviews; the live demo uses it). |

### n8n container (`.env`, read by Docker Compose)

| Variable | Purpose |
|---|---|
| `N8N_ENCRYPTION_KEY` | Encrypts n8n credentials at rest. |
| `LENDLOOP_CONVEX_SITE_URL` | Base URL of the Convex HTTP actions (`…convex.site`, or port 3211 locally). |
| `LENDLOOP_EVENTS_WEBHOOK_SECRET` | Same value as `N8N_EVENTS_WEBHOOK_SECRET`. Becomes the inbound JWT credential. |
| `LENDLOOP_AUTOMATION_API_SECRET` | Same value as `AUTOMATION_API_SECRET`. Becomes the outbound JWT credential. |
| `N8N_PUBLIC_URL` | Optional. Public base URL of n8n. Defaults to `http://localhost:5678/`. |

No secret appears in the code or in the exported workflow JSON. The container entrypoint (`n8n/docker/bootstrap.mjs`) turns the two secrets into encrypted n8n credentials at start-up. It writes them to a `0600` temp file, imports it, and deletes it.

## Architecture

```mermaid
flowchart LR
	subgraph Browser
		UI["Next.js app<br/>(App Router, client components)"]
	end
	Clerk["Clerk<br/>(sign-in, session JWT)"]
	subgraph Convex
		Fn["Queries and mutations<br/>RBAC wrappers + state machine"]
		DB[("Tables")]
		Outbox["Outbox + scheduler<br/>retries with backoff"]
		Http["HTTP actions<br/>/automation/*"]
	end
	subgraph n8n
		WF1["Request notifications<br/>(webhook)"]
		WF2["Overdue reminders<br/>(daily 09:00 UTC)"]
		WF3["Error handler"]
	end

	UI -- "sign in" --> Clerk
	UI -- "Clerk token (aud: convex)" --> Fn
	Fn --> DB
	Fn -- "event row, same transaction" --> Outbox
	Outbox -- "POST, signed HS256 token" --> WF1
	WF1 -- "signed write-back" --> Http
	WF2 -- "signed: list overdue, notify, record status" --> Http
	WF1 -. "failed run" .-> WF3
	WF2 -. "failed run" .-> WF3
	WF3 -- "signed failure report" --> Http
	Http --> DB
```

### How a borrow request flows

1. A borrower calls `requests.create`. In one transaction, Convex validates the request, inserts it, inserts an outbox event, and schedules `automation.deliverEvent`.
2. `deliverEvent` claims the event, signs it as an HS256 JWT, and posts it to the n8n webhook.
3. The n8n **Request event** webhook verifies the token with its JWT credential before any node runs. An IF node then checks `iss`, `aud`, and `purpose`.
4. **Compose message** turns the event into a short message for the lender or the borrower.
5. n8n signs a write-back token and calls `POST /automation/notifications`. Convex stores the in-app notification once per `dedupeKey` (the Convex `eventId`) and adds an activity entry to the request.
6. n8n responds 200, and Convex marks the outbox event `delivered`. If n8n answers 5xx or times out, Convex retries.

The overdue workflow runs daily at 09:00 UTC:

1. It fetches overdue loans from `POST /automation/overdue-loans`.
2. It sends each borrower an in-app reminder keyed `reminder:<requestId>:<date>`.
3. It records `sent` or `failed` at `POST /automation/reminder-status`.

Loans that already got a reminder today are not returned again, so a re-run on the same day sends nothing twice.

### The data model

| Table | Holds |
|---|---|
| `users` | Clerk token identifier, display name, `role`, `trustedLender`. |
| `tools` | Listing fields, owner, and `status`: `active` or `removed`. Listings are soft-deleted so loan history stays intact. |
| `requests` | Borrow requests and loans: dates, a snapshot of the tool name, `status`, and the close reason. |
| `notifications` | In-app inbox, unique by `dedupeKey`. |
| `automationActivity` | Per-loan automation history ("Reminder sent 2 days ago"), unique by `dedupeKey`. |
| `outbox` | Convex → n8n events: status, attempts, next attempt, last error. |
| `automationFailures` | Failed n8n executions reported by the error workflow. |
| `auditLog` | Admin and role changes. |

A request moves through a small state machine (`convex/model/domain.ts`). The `TRANSITIONS` table says who can trigger each move and who gets notified:

| Action | From | To | Who | Notifies |
|---|---|---|---|---|
| `approve` | pending | approved | lender | borrower |
| `decline` | pending | declined | lender | borrower |
| `cancel` | pending | cancelled | borrower | lender |
| `markReturned` | approved | returned | lender | borrower |

Approving a request declines the other pending requests whose dates overlap. A new request that overlaps an approved loan is rejected.

## Interface

The UI is built around a workshop shadow board, where each tool's outline is painted on the pegboard so you can see what's missing. In LendLoop a tool that's available hangs solid, and a tool that's out leaves a dashed outline with its due date. That idea is used everywhere availability shows up, so it never relies on color alone.

- **Type:** Archivo, one variable family. Headings use its widest setting (125%), like the label on a power tool. Body text uses the normal width.
- **Color:** machine-paint gray-green (`#3b4c46`) for the board and primary actions, safety yellow (`#f2c12e`) for outlines and highlights, red only for overdue and destructive actions. Text contrast is at least 5.2:1.
- **Layout:** a top navigation bar on desktop and a bottom tab bar on phones. Dialogs open as bottom sheets on phones. Requests are grouped by what needs doing: lenders see "Waiting for your answer" first, borrowers see "With you now" first, and closed requests are folded away.
- **States:** every list has a loading skeleton, an empty state with a next step, and an error state with "Try again". A failing query takes down only its own section. The app also covers signing in, account setup and its failure, going offline, non-admins opening `/admin`, and unknown URLs. Successful actions show a toast; errors stay next to the control that failed.
- **Details:** filters and search are kept in the URL, destructive actions ask first, dialogs trap focus and return it on close, there is a skip link, and the landing animation turns off with reduced motion.

Design rules came from these skills: Anthropic's `frontend-design` (design plan and review), Vercel's `web-design-guidelines` and `react-best-practices`, and the web parts of `ui-ux-pro-max`. Anthropic's `webapp-testing` shaped the Playwright approach below.

## Security decisions

**Authorization lives in Convex, not in the UI.**

- Public functions are built with four wrappers in `convex/model/auth.ts`: `userQuery`, `userMutation`, `adminQuery`, and `adminMutation`. They resolve the caller from `ctx.auth` and the `users` table. No function takes a user ID from the client.
- Ownership checks are pure functions in `convex/model/permissions.ts`: `canEditTool`, `canRemoveTool`, and `checkTransition`. The tests call the real mutations as different users.
- A user edits and deletes only their own listings and acts only on requests where they are the lender or the borrower. An admin removes any listing, sees every loan, and grants or revokes Trusted Lender. Admins do not act on other people's requests.
- The `admin` role is stored in Convex and changes only through `ADMIN_EMAILS` (verified email only, or `*` for everyone in a demo) or the internal `users:setRole` mutation. Role changes, Trusted Lender changes, listing removals, and delivery retries go to `auditLog`.
- The Next.js server holds no secret. Pages render on the client, and Convex verifies the Clerk token on every call, so signed-out visitors see a sign-in prompt and get no data.

**n8n and Convex authenticate each other with signed tokens.**

- Each direction has its own secret. A leaked secret lets an attacker forge traffic in one direction only.
- Tokens are HS256 JWTs, which means HMAC-SHA256 over the token. The payload travels in the claims, so the signature covers everything the receiver uses. Receivers ignore the request body.
- Receivers pin the algorithm, `iss`, `aud`, and a `purpose` claim per endpoint. A token minted for one endpoint is rejected by the others. Tokens expire after 5 minutes.
- n8n checks inbound tokens with its built-in Webhook **JWT Auth**. A bad token gets a 403 before any workflow node runs. Outbound tokens come from the n8n **JWT** node. Both read the secret from an encrypted n8n credential, so workflows don't need `$env` and `N8N_BLOCK_ENV_ACCESS_IN_NODE` stays `true`.
- Convex verifies tokens with `jose`. It returns 401 for a missing, forged, expired, or wrong-purpose token, and 503 when the secret is not configured.
- Every Convex write that n8n can trigger is an `internalMutation`. The signed HTTP action is the only way in. Inputs are checked against Convex validators and length limits. The recipient of a notification must be the lender or the borrower of that request.

**Input and abuse limits.** Text fields are trimmed and length-checked. Dates must be real `YYYY-MM-DD` dates, start no earlier than yesterday (to tolerate time zones), last at most 30 days, and begin within 180 days. Each user can have up to 50 active listings and 20 pending requests.

**Headers.** Next.js sends `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, a strict referrer policy, and a restrictive `Permissions-Policy`. Fonts are self-hosted from npm, so pages make no requests to Google Fonts.

## Data minimization

- **Public page:** `tools.listAvailablePublic` returns only `_id`, `name`, and `category`. Owner details never leave Convex for signed-out visitors.
- **Users table:** stores a display name, the Clerk token identifier, the role, and the Trusted Lender flag. LendLoop never stores email addresses. `ADMIN_EMAILS` is compared to the token claim at sign-in and discarded.
- **What n8n receives for a request event:** event ID and type, request ID, status, previous status, close reason, tool name, dates, and the recipient's opaque user ID and party. n8n gets no names, emails, descriptions, or messages.
- **Overdue list:** request ID, borrower ID, tool name, end date, and days overdue.
- **Notifications** go to an in-app inbox through Convex, so n8n never needs an email address. To send email instead, add a channel node in n8n and fetch the address in that branch only.
- **n8n execution data:** the request-notification workflow doesn't store successful runs, because they hold names and message text. Failed runs and the daily reminder runs are kept for 7 days (`EXECUTIONS_DATA_MAX_AGE=168`), then pruned.
- **Logs:** Convex logs only the reason code of rejected tokens, never the token.
- **The borrow note** is visible only to the lender, the borrower, and admins.

## Reliability and error handling

| Concern | How it's handled |
|---|---|
| Event lost if n8n is down | Transactional outbox. The event row is written in the same transaction as the state change, and the delivery runs as a scheduled action. |
| n8n down or slow | 15 s timeout. 5xx, 408, 429, and network errors retry after 30 s, 2 min, 10 min, and 30 min. After 5 attempts the event is `failed`. |
| Permanent rejection (other 4xx) | Marked `failed` on the first attempt, because retrying a bad signature won't help. |
| Crashed delivery | Each attempt holds a 60 s lease. A cron job (`crons.ts`) re-drives `pending` and `delivering` rows that missed their time. |
| Double delivery | `claimDelivery` lets only one runner hold an event. Event IDs come from the transition (`<requestId>:pending->approved`), so each transition maps to one event. |
| Duplicate write-backs | Notifications are unique by `dedupeKey`. Reminder status is upserted by `reminder:<requestId>:<date>`, and a `sent` status is never downgraded. Convex mutations are serializable transactions, so concurrent retries can't create a second row. |
| n8n node failures | In the webhook workflow, the write-back tries twice with a 4 s timeout, so the whole run finishes inside Convex's 15 s window; after that, Convex's own outbox retries. Every fallible node has an error output that ends at a Respond to Webhook node with a 4xx or 5xx code. The daily and error workflows retry HTTP calls 3 times. |
| Workflow efficiency | A token that wasn't issued for the webhook is rejected before any other node runs. The daily run composes all reminders in one Code step and sends them in batches of 10. Each workflow has an execution timeout. |
| Failed runs | Both workflows use **LendLoop · Error handler** as their error workflow. It reports each failed execution to Convex, and admins see it under **Automation health**. A reminder that could not be delivered is recorded as `failed`, then **Fail run** marks the execution as failed so the error workflow fires. |
| Operator recovery | Admins can retry `failed` and `skipped` deliveries from the admin page. |

The bonus is implemented. Each loan shows its recent automation activity, for example "Overdue reminder sent to borrower (in-app), 2 days ago".

## Integration API

The web app talks to Convex through typed queries and mutations, so it has no REST API of its own. The HTTP surface is the signed contract between Convex and n8n, documented in [`public/openapi.yaml`](public/openapi.yaml) (OpenAPI 3.1) and served as a read-only Swagger UI at [`/api-docs`](https://lendloop-production-ecad8c07.up.railway.app/api-docs).

| Called by | Endpoint | Token `purpose` |
|---|---|---|
| n8n | `POST /automation/notifications` | `notification.deliver` |
| n8n | `POST /automation/overdue-loans` | `overdue.list` |
| n8n | `POST /automation/reminder-status` | `reminder.status` |
| n8n | `POST /automation/workflow-failures` | `workflow.failure` |
| n8n | `POST /automation/upcoming-loans` | `upcoming.list` |
| n8n | `POST /automation/stale-requests` | `stale.process` |
| n8n | `POST /automation/weekly-summary` | `summary.weekly` |
| n8n | `POST /automation/email-recipient` | `email.lookup` |
| Convex | `POST /webhook/lendloop/request-events` (n8n) | `request.event` |

The spec covers the signing scheme, the claims each endpoint expects, and every response code. `convex/openapi.test.ts` keeps it honest: it validates the document against the OpenAPI 3.1 schema, checks that it lists exactly the routes in `convex/http.ts`, and checks that each payload schema has the same fields as the Convex validator. `npm run lint:api` runs Redocly's recommended rules.

## Docs MCP server

An MCP server at [`/mcp`](https://lendloop-production-ecad8c07.up.railway.app/mcp) lets an AI agent read this project instead of scraping it: the README and deploy guide, the OpenAPI contract and the seven n8n workflows, plus the live public board. It speaks MCP 2026-07-28 over stateless Streamable HTTP, and serves 2025-era clients through the official TypeScript SDK's stateless fallback.

```bash
claude mcp add --transport http lendloop-docs https://lendloop-production-ecad8c07.up.railway.app/mcp
```

| Tool | What it returns |
|---|---|
| `lendloop_project_overview` | Start here: links, stack, every document's headings |
| `lendloop_search_docs` | Ranked sections with snippets for a query |
| `lendloop_read_doc_section` | One section (or a whole document) as Markdown |
| `lendloop_list_api_endpoints` / `lendloop_get_api_endpoint` | The signed contract, with schemas inlined |
| `lendloop_list_workflows` / `lendloop_get_workflow` | Each workflow's description, settings and node graph |
| `lendloop_public_board` | What the signed-out home page shows right now |

Every tool is annotated read-only and returns text plus `structuredContent` with an output schema; unknown names come back as tool errors that list the valid ones. Resources expose the raw files (`lendloop://docs/readme`, `lendloop://api/openapi.yaml`, `lendloop://n8n/workflows/{id}`) with a 5-minute public cache hint, and the `review_lendloop` prompt walks a reviewer through the brief. It reads only files already in this repository and public board data, so it needs no auth. Code: [`lib/mcp/`](lib/mcp) and [`app/mcp/route.ts`](app/mcp/route.ts); `tests/mcp/` runs the same checks against both protocol eras.

## Tests

```bash
npm test           # 73 tests: Convex (RBAC, state machine, outbox, signed endpoints, idempotency), the API contract, the docs MCP server, UI helpers
npm run typecheck  # app and Convex
npm run lint
npm run lint:api   # OpenAPI spec, Redocly recommended rules
npm run test:ui    # 154 Playwright tests of the interface and the API docs page, on desktop and phone sizes
npm run test:e2e   # 12 round trips through the real n8n workflows (needs a running n8n, see below)
```

### Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request, in three parallel jobs:

1. **Checks:** typecheck, lint, the OpenAPI lint, `npm test`, and a production build.
2. **Interface:** the Playwright suite in Chromium. Traces of failed tests are kept for 7 days.
3. **n8n end-to-end:** builds the image from `n8n/Dockerfile`, starts it with test-only secrets, and runs `npm run test:e2e` against it. This is the same image and bootstrap that runs on Railway.

### Interface tests

`npm run test:ui` builds a preview of the real pages with stand-ins for `convex/react` and `@clerk/nextjs` (see `preview/`), then runs Playwright against it on a 1280 px desktop and a 375 px phone. The URL picks the scenario, for example `/browse?q.tools:list=error` or `/admin?role=user`. The preview build goes to `.next-preview` and is never deployed.

- **API docs** (`tests/ui/api-docs.spec.ts`): the Swagger page lists all five endpoints, is read-only, and the spec is served.
- **States** (`tests/ui/states.spec.ts`): 34 pages and states, including data, empty, loading, failed, very long text, signed out, account setup, offline, non-admin and not found. Each one checks the visible text, that nothing scrolls sideways, that no script error escaped, and that axe finds no serious WCAG 2.2 AA issue.
- **Interactions** (`tests/ui/interactions.spec.ts`): borrowing, including the error path and Escape; filters and search kept in the URL; listing, editing and deleting; approve and decline with confirmation; notifications by keyboard; the admin filter and retry; the skip link; page titles; reduced motion.

Set `CHROME_PATH` to use an installed Chrome, or run `npx playwright install chromium` first.

`convex/n8n.e2e.test.ts` runs the real workflow JSON in a real n8n against the real Convex handlers. The test starts a small HTTP bridge on port 3211 that serves the `convex-test` backend, so n8n talks to the same `http.ts` code as in production. It covers these cases:

- A request reaches the lender's inbox, and an approval reaches the borrower's.
- A forged token gets a 403 from n8n.
- The overdue run reminds a borrower once, and a second run sends nothing.
- An undeliverable reminder is recorded as `failed`, then recovers on the next run.
- A failed run is reported through the error workflow.

It is skipped unless `N8N_E2E_URL` is set. I ran it against n8n 2.50.6 installed from npm on Node 24, configured like this:

```bash
export N8N_ENCRYPTION_KEY=e2e-only-encryption-key-0000000000
export LENDLOOP_EVENTS_WEBHOOK_SECRET=test-webhook-secret-0123456789abcdefgh
export LENDLOOP_AUTOMATION_API_SECRET=test-automation-secret-0123456789abcdef
export LENDLOOP_CONVEX_SITE_URL=http://127.0.0.1:3211
export LENDLOOP_WORKFLOW_DIR=$PWD/n8n/workflows
node n8n/docker/bootstrap.mjs && n8n start
```

The two secrets must match `convex/test.helpers.ts`. Then, in a second terminal:

```bash
N8N_E2E_URL=http://127.0.0.1:5678 N8N_E2E_CLI=/path/to/n8n-cli npm run test:e2e
```

`N8N_E2E_CLI` is one executable that runs the n8n CLI with `N8N_RUNNERS_BROKER_PORT=5690` and `NODE_ENV=production`. The test runs `<cli> execute --id=lendloopOverdueReminders` to start the daily workflow on demand. If n8n runs in Docker, set `N8N_E2E_BRIDGE_HOST=0.0.0.0` so the container can reach the bridge.

## Running this in production

What I would change before real users:

- **Hosting.** Deploy as in [DEPLOY.md](DEPLOY.md), then switch to a Clerk production instance with its own domain and a custom domain for the app.
- **n8n.** Use PostgreSQL instead of SQLite, run task runners in external mode (`n8nio/runners`), put n8n behind HTTPS with `N8N_SECURE_COOKIE=true`, and pin and upgrade the image deliberately. 3.x is the next major. The workflows use no node that 3.0 removes.
- **Secrets.** Keep secrets in a secret manager and rotate them. To rotate without downtime, accept both the old and the new secret for a short overlap. Use the n8n external-secrets integration instead of import-at-boot.
- **Replay protection.** Store each token's `jti` for its lifetime and reject reuse. Today, idempotent writes make a replay harmless, but the overdue read could still be replayed within 5 minutes.
- **Real delivery channels.** Add email or push in n8n behind the same signed write-back, with per-user notification preferences and an unsubscribe link.
- **Scale.** Lists stop at 100 to 200 rows today. Add Convex pagination to every list, and keep a `currentLoan` field on `tools` instead of scanning approved loans.
- **Observability.** Send Convex logs and n8n execution events to Datadog or Sentry. Alert when outbox `failed` is above zero or when a run is missing.
- **Abuse.** Add rate limits per user and IP (for example `@convex-dev/rate-limiter`) and a report-listing flow for moderation. Add a Content-Security-Policy that allows Clerk's domains.
- **Privacy and compliance.** Write a data-retention job for old requests and notifications, export and delete user data on request (wired to Clerk's `user.deleted` webhook), and review the n8n execution data retention.

## Project layout

```
app/                     Next.js routes. (app)/ holds the signed-in pages, one *View.tsx each.
components/              AppShell, ToolTag, RequestList, BorrowDialog, ToolForm, NotificationBell.
  ui/                    Button, Field, Dialog, Toast, and the loading, empty and error states.
lib/                     Date helpers and request grouping, with unit tests.
preview/                 Stand-ins for Convex and Clerk used only by the UI tests.
tests/ui/                Playwright tests of every page state and the main interactions.
public/openapi.yaml      OpenAPI 3.1 spec of the Convex ↔ n8n endpoints, shown at /api-docs.
.github/workflows/ci.yml CI: checks, interface tests, n8n end-to-end.
convex/
  schema.ts              Tables and indexes.
  users.ts tools.ts requests.ts notifications.ts admin.ts
  automation.ts          Outbox delivery, sweeper, n8n write-back mutations.
  http.ts                Signed /automation/* endpoints.
  crons.ts               Outbox sweeper.
  model/                 Domain types, permissions, signing, validation, views.
  *.test.ts              convex-test suites. n8n.e2e.test.ts runs against a real n8n.
n8n/
  workflows/             Exported workflow JSON (no secrets).
  docker/                Entrypoint and bootstrap that import credentials and workflows.
  Dockerfile             n8nio/n8n:2.50.6 with the LendLoop workflows baked in.
docker-compose.yml       Local n8n.
DEPLOY.md                Railway deployment guide.
```
