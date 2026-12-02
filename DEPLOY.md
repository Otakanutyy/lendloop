# Deploy to Railway

This guide deploys LendLoop as two Railway services from this repository: the Next.js app and n8n. Convex and Clerk stay on their own hosted platforms. Read [Running this in production](README.md#running-this-in-production) for what to harden beyond a demo.

## 1. Prepare Convex and Clerk

1. In the Convex dashboard, open your project's **Production** deployment.
2. Generate a production **deploy key**. Railway uses it to push functions during each build.
3. Note the deployment's HTTP actions URL, `https://<deployment>.convex.site`.
4. In Clerk, keep the development instance for a demo, or create a production instance with your own domain. Activate the Convex integration on the instance you use, and add the `name`, `email` and `email_verified` claims to the session token as the README shows. Note its Frontend API URL and its two API keys.

## 2. Deploy n8n

1. Create a Railway service from this repository and set its root directory to `n8n`. Railway builds `n8n/Dockerfile`.
2. Attach a volume mounted at `/home/node/.n8n`. Without it, n8n loses its database on every deploy. The image sets `N8N_USER_FOLDER=/home/node`, so n8n writes there even when it runs as root.
3. Generate a public domain.
4. Set these variables. Railway's `secret()` function generates the secrets, so nobody has to copy them by hand. `RAILWAY_RUN_UID=0` lets n8n write to the root-owned volume:

	```env
	PORT=5678
	RAILWAY_RUN_UID=0
	N8N_ENCRYPTION_KEY=${{secret(48)}}
	LENDLOOP_EVENTS_WEBHOOK_SECRET=${{secret(48)}}
	LENDLOOP_AUTOMATION_API_SECRET=${{secret(48)}}
	LENDLOOP_CONVEX_SITE_URL=https://<deployment>.convex.site
	N8N_WEBHOOK_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}/
	N8N_EDITOR_BASE_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}/
	N8N_SECURE_COOKIE=true
	N8N_PROXY_HOPS=1
	```

5. Deploy, open the n8n domain, and create the owner account. The three LendLoop workflows are already imported and published.

## 3. Deploy the Next.js app

1. Create a second Railway service from this repository, with the repository root as its root directory.
2. Set the build command to `npm run build:deploy`. It runs `scripts/sync-convex-env.mjs`, then `convex deploy`, which pushes the functions and passes `NEXT_PUBLIC_CONVEX_URL` to `next build`.
3. Keep the start command `npm run start`, and generate a public domain on port 8080.
4. Set these variables. The last three reference the n8n service, and the sync script copies them to the Convex deployment on every build, so each secret has one source:

	```env
	CONVEX_DEPLOY_KEY=<production deploy key>
	NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<Clerk publishable key>
	N8N_EVENTS_WEBHOOK_URL=https://${{n8n.RAILWAY_PUBLIC_DOMAIN}}/webhook/lendloop/request-events
	N8N_EVENTS_WEBHOOK_SECRET=${{n8n.LENDLOOP_EVENTS_WEBHOOK_SECRET}}
	AUTOMATION_API_SECRET=${{n8n.LENDLOOP_AUTOMATION_API_SECRET}}
	```

5. Deploy.

## 4. Set the remaining Convex variable

In the Convex dashboard, open the production deployment's environment variables and set `CLERK_JWT_ISSUER_DOMAIN` to the Clerk Frontend API URL. To make yourself an admin, either add `ADMIN_EMAILS` to the app service (it is synced too) or, after your first sign-in, run `users:setRole` from the dashboard's **Functions** page with your user ID.

## 5. Check the deployment

1. Open the app domain. The public shelf loads without signing in.
2. Sign in with the address in `ADMIN_EMAILS`. The **Admin** tab appears.
3. From a second account, request a tool. The lender's bell shows **New borrow request** within a few seconds.
4. In **Admin → Automation health**, every counter is 0.
5. In n8n, run **LendLoop · Overdue reminders** with **Execute workflow** and confirm the run succeeds.
