import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const WORKFLOW_DIR = process.env.LENDLOOP_WORKFLOW_DIR ?? "/lendloop/workflows";
// The error handler and the email sub-workflow go first: the others call them.
const PUBLISH_ORDER = [
  "lendloopErrorHandler",
  "lendloopSendEmail",
  "lendloopRequestNotify",
  "lendloopOverdueReminders",
  "lendloopUpcomingReminders",
  "lendloopStaleRequests",
  "lendloopWeeklySummary",
];
const RESEND_API_URL = "https://api.resend.com/emails";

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

function optional(name) {
  const value = process.env[name]?.trim() ?? "";
  return value.length > 0 ? value : null;
}

function optionalUrl(name) {
  return optional(name) === null ? null : requireUrl(name);
}

/** Email is off unless both the sender and the API key are set. */
function emailSettings() {
  const from = optional("LENDLOOP_EMAIL_FROM");
  const apiKey = optional("LENDLOOP_EMAIL_API_KEY");
  if ((from === null) !== (apiKey === null)) {
    throw new Error("Set both LENDLOOP_EMAIL_FROM and LENDLOOP_EMAIL_API_KEY, or neither (email off)");
  }
  return { from: from ?? "", apiKey, apiUrl: optionalUrl("LENDLOOP_EMAIL_API_URL") ?? RESEND_API_URL };
}

/** Writes deployment values into every workflow's "Config" node, by field name. */
function applyConfig(workflow, values) {
  for (const node of workflow.nodes) {
    if (node.name !== "Config" || node.type !== "n8n-nodes-base.set") continue;
    for (const assignment of node.parameters.assignments.assignments) {
      if (Object.hasOwn(values, assignment.name)) assignment.value = values[assignment.name];
    }
  }
  return workflow;
}

function n8n(...args) {
  execFileSync("n8n", args, { stdio: ["ignore", "inherit", "inherit"] });
}

function jwtCredential(id, name, secret) {
  return { id, name, type: "jwtAuth", data: { keyType: "passphrase", secret, algorithm: "HS256" } };
}

const email = emailSettings();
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
  {
    // Always present so the email workflow imports; it is only used when email is on.
    id: "lendloopEmailApi",
    name: "LendLoop · Email API (Resend)",
    type: "httpHeaderAuth",
    data: { name: "Authorization", value: `Bearer ${email.apiKey ?? "email-not-configured"}` },
  },
];
const config = {
  convexSiteUrl: requireUrl("LENDLOOP_CONVEX_SITE_URL"),
  emailFrom: email.from,
  emailApiUrl: email.apiUrl,
  appUrl: optionalUrl("LENDLOOP_APP_URL") ?? "",
};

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
    const workflow = JSON.parse(readFileSync(path.join(WORKFLOW_DIR, file), "utf8"));
    writeFileSync(path.join(workflowsOut, file), JSON.stringify(applyConfig(workflow, config)));
  }
  n8n("import:workflow", "--separate", `--input=${workflowsOut}`);
  for (const id of PUBLISH_ORDER) n8n("publish:workflow", `--id=${id}`);
  console.log(
    `LendLoop workflows imported and published (Convex: ${config.convexSiteUrl}, email: ${config.emailFrom ? "on" : "off"})`,
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
