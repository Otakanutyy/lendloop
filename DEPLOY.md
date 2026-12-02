# Deploy to Railway

This guide deploys LendLoop as two Railway services from this repository: the Next.js app and n8n. Convex and Clerk stay on their own hosted platforms. Read [Running this in production](README.md#running-this-in-production) for what to harden beyond a demo.

## 1. Prepare Convex and Clerk

1. In the Convex dashboard, open your project's **Production** deployment.
2. Generate a production **deploy key**. Railway uses it to push functions during each build.
3. Note the deployment's HTTP actions URL, `https://<deployment>.convex.site`.
4. In Clerk, keep the development instance for a demo, or create a production instance with your own domain. Activate the Convex integration on the instance you use. Note its Frontend API URL and its two API keys.
5. Run `npm run secret` twice: one value for the events webhook, one for the automation API. Run it a third time for `N8N_ENCRYPTION_KEY`.

## 2. Deploy n8n

1. Create a Railway service from this repository and set its root directory to `n8n`. Railway builds `n8n/Dockerfile`.
2. Attach a volume mounted at `/home/node/.n8n`. Without it, n8n loses its database on every deploy.
3. Generate a public domain and route it to port `5678`.
4. Set these variables:

	| Variable | Value |
	|---|---|
	| `N8N_ENCRYPTION_KEY` | third secret |
	| `LENDLOOP_CONVEX_SITE_URL` | `https://<deployment>.convex.site` |
	| `LENDLOOP_EVENTS_WEBHOOK_SECRET` | events webhook secret |
	| `LENDLOOP_AUTOMATION_API_SECRET` | automation API secret |
	| `N8N_WEBHOOK_URL` | `https://<n8n domain>/` |
	| `N8N_EDITOR_BASE_URL` | `https://<n8n domain>/` |
	| `N8N_SECURE_COOKIE` | `true` |

5. Deploy, open the n8n domain, and create the owner account. The three LendLoop workflows are already imported and published.

## 3. Set the Convex production variables

```bash
npx convex env set --prod CLERK_JWT_ISSUER_DOMAIN https://<clerk frontend api>
npx convex env set --prod N8N_EVENTS_WEBHOOK_URL https://<n8n domain>/webhook/lendloop/request-events
npx convex env set --prod N8N_EVENTS_WEBHOOK_SECRET <events webhook secret>
npx convex env set --prod AUTOMATION_API_SECRET <automation API secret>
npx convex env set --prod ADMIN_EMAILS you@example.com
```

You can also set them in the Convex dashboard under the production deployment's environment variables.

## 4. Deploy the Next.js app

1. Create a second Railway service from this repository, with the repository root as its root directory.
2. Set the build command to `npm run build:deploy`. It runs `convex deploy`, which pushes the functions and passes `NEXT_PUBLIC_CONVEX_URL` to `next build`.
3. Keep the start command `npm run start`.
4. Set these variables:

	| Variable | Value |
	|---|---|
	| `CONVEX_DEPLOY_KEY` | production deploy key |
	| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
	| `CLERK_SECRET_KEY` | Clerk secret key |

5. Generate a public domain and deploy.

## 5. Check the deployment

1. Open the app domain. The public shelf loads without signing in.
2. Sign in with the address in `ADMIN_EMAILS`. The **Admin** tab appears.
3. From a second account, request a tool. The lender's bell shows **New borrow request** within a few seconds.
4. In **Admin → Automation health**, every counter is 0.
5. In n8n, run **LendLoop · Overdue reminders** with **Execute workflow** and confirm the run succeeds.
