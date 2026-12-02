const MIN_SECRET_LENGTH = 32;

type Env = Record<string, string | undefined>;

export type N8nWebhookConfig =
  | { kind: "enabled"; webhookUrl: string; secret: string }
  | { kind: "disabled"; reason: string };

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

export function readN8nWebhookConfig(env: Env = process.env): N8nWebhookConfig {
  const rawUrl = env.N8N_EVENTS_WEBHOOK_URL?.trim();
  const secret = env.N8N_EVENTS_WEBHOOK_SECRET?.trim();
  if (!rawUrl) return { kind: "disabled", reason: "N8N_EVENTS_WEBHOOK_URL is not set" };
  const url = parseHttpUrl(rawUrl);
  if (url === null) {
    return { kind: "disabled", reason: "N8N_EVENTS_WEBHOOK_URL is not a valid http(s) URL" };
  }
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    return {
      kind: "disabled",
      reason: `N8N_EVENTS_WEBHOOK_SECRET must be at least ${MIN_SECRET_LENGTH} characters`,
    };
  }
  return { kind: "enabled", webhookUrl: url.toString(), secret };
}

export function readAutomationApiSecret(env: Env = process.env): string | null {
  const secret = env.AUTOMATION_API_SECRET?.trim();
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

export function readAdminEmails(env: Env = process.env): ReadonlySet<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );
}
