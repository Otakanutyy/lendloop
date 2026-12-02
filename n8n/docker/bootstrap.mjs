import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const WORKFLOW_DIR = process.env.LENDLOOP_WORKFLOW_DIR ?? "/lendloop/workflows";
const CONVEX_URL_PLACEHOLDER = "https://YOUR-DEPLOYMENT.convex.site";
const PUBLISH_ORDER = ["lendloopErrorHandler", "lendloopRequestNotify", "lendloopOverdueReminders"];

function requireSecret(name) {
  const value = process.env[name]?.trim() ?? "";
  if (value.length < 32) {
    throw new Error(`${name} must be set to at least 32 characters (see .env.example)`);
  }
  return value;
}

function requireUrl(name) {
  const value = process.env[name]?.trim() ?? "";
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url === null || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${name} must be an http(s) URL, for example https://happy-otter-123.convex.site`);
  }
  return value.replace(/\/+$/, "");
}

function n8n(...args) {
  execFileSync("n8n", args, { stdio: ["ignore", "inherit", "inherit"] });
}

function jwtCredential(id, name, secret) {
  return { id, name, type: "jwtAuth", data: { keyType: "passphrase", secret, algorithm: "HS256" } };
}

const credentials = [
  jwtCredential(
    "lendloopJwtInbound",
    "LendLoop · Convex → n8n (JWT)",
    requireSecret("LENDLOOP_EVENTS_WEBHOOK_SECRET"),
  ),
  jwtCredential(
    "lendloopJwtOutbound",
    "LendLoop · n8n → Convex (JWT)",
    requireSecret("LENDLOOP_AUTOMATION_API_SECRET"),
  ),
];
const convexSiteUrl = requireUrl("LENDLOOP_CONVEX_SITE_URL");

const workDir = mkdtempSync(path.join(tmpdir(), "lendloop-"));
try {
  const credentialsFile = path.join(workDir, "credentials.json");
  writeFileSync(credentialsFile, JSON.stringify(credentials), { mode: 0o600 });
  chmodSync(credentialsFile, 0o600);
  n8n("import:credentials", `--input=${credentialsFile}`);
  rmSync(credentialsFile, { force: true });

  const workflowsOut = path.join(workDir, "workflows");
  mkdirSync(workflowsOut, { recursive: true });
  for (const file of readdirSync(WORKFLOW_DIR).filter((name) => name.endsWith(".json"))) {
    const source = readFileSync(path.join(WORKFLOW_DIR, file), "utf8");
    writeFileSync(path.join(workflowsOut, file), source.replaceAll(CONVEX_URL_PLACEHOLDER, convexSiteUrl));
  }
  n8n("import:workflow", "--separate", `--input=${workflowsOut}`);
  for (const id of PUBLISH_ORDER) n8n("publish:workflow", `--id=${id}`);
  console.log(`LendLoop workflows imported and published (Convex: ${convexSiteUrl})`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
