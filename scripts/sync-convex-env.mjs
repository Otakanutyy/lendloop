import { execFileSync } from "node:child_process";

const SYNCED = ["N8N_EVENTS_WEBHOOK_URL", "N8N_EVENTS_WEBHOOK_SECRET", "AUTOMATION_API_SECRET", "ADMIN_EMAILS"];

if (!process.env.CONVEX_DEPLOY_KEY) {
  console.log("sync-convex-env: CONVEX_DEPLOY_KEY not set, skipping");
  process.exit(0);
}

for (const name of SYNCED) {
  const value = process.env[name]?.trim();
  if (!value) continue;
  execFileSync("npx", ["convex", "env", "set", name], {
    input: value,
    stdio: ["pipe", "ignore", "inherit"],
  });
  console.log(`sync-convex-env: set ${name}`);
}
