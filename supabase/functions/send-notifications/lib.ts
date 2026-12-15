// Phase V PR3: pure helpers for the email-outbox drainer. index.ts wires
// these to the real Supabase client, Resend, and Deno.env; the tests
// wire them to plain values.

export type DeliveryConfig =
  | { enabled: true; apiKey: string; from: string }
  | { enabled: false; reason: string };

import { type Block, esc, renderEmail } from "../_shared/email-layout.ts";

const DEFAULT_FROM = "OneLedger <notifications@cybersafehills.com>";

export function secretsEqual(
  presented: string | null,
  expected: string,
): boolean {
  if (!presented || presented.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= presented.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

export function authorizeDrainRequest(
  request: Request,
  get: (key: string) => string | undefined,
): "ok" | "method_not_allowed" | "unauthorized" | "secret_not_configured" {
  if (request.method !== "POST") return "method_not_allowed";
  const expected = (get("NOTIFICATION_CRON_SECRET") ?? "").trim();
  if (expected.length < 32) return "secret_not_configured";
  return secretsEqual(
      request.headers.get("x-notification-cron-secret"),
      expected,
    )
    ? "ok"
    : "unauthorized";
}

/**
 * Email delivery is dark unless BOTH switches are set, matching this
 * repo's other opt-in integrations (SCAN_TO_PAY_ENABLED etc.):
 *   NOTIFICATION_EMAIL_ENABLED = "true"
 *   RESEND_API_KEY             = <a Resend API key>
 * NOTIFICATION_EMAIL_FROM overrides the sender.
 */
export function deliveryConfig(
  get: (key: string) => string | undefined,
): DeliveryConfig {
  if (get("NOTIFICATION_EMAIL_ENABLED") !== "true") {
    return {
      enabled: false,
      reason: "NOTIFICATION_EMAIL_ENABLED is not 'true'",
    };
  }
  const apiKey = (get("RESEND_API_KEY") ?? "").trim();
  if (!apiKey) {
    return { enabled: false, reason: "RESEND_API_KEY is not set" };
  }
  return {
    enabled: true,
    apiKey,
    from: (get("NOTIFICATION_EMAIL_FROM") ?? "").trim() || DEFAULT_FROM,
  };
}

export type PendingEmail = {
  id: string;
  email: string;
  title: string;
  body: string | null;
};

export type ResendRequest = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
};

/** Maps one outbox row to a Resend `POST /emails` body. */
export function buildResendRequest(
  row: PendingEmail,
  from: string,
  /** https origin the logo is served from; empty leaves the picture out. */
  assetBase = "",
): ResendRequest {
  const body = (row.body ?? "").trim();
  const blocks: Block[] = body.length > 0
    ? body.split(/\n{2,}/).map((part) => ({
      type: "p",
      html: esc(part).replace(/\n/g, "<br>"),
    }))
    : [];
  const reason =
    "You're getting this because of your OneLedger notification settings. Change them any time in Settings, Notifications.";
  return {
    from,
    to: [row.email],
    subject: row.title,
    text: body.length > 0 ? `${row.title}\n\n${body}` : row.title,
    html: renderEmail({
      preheader: body.slice(0, 110) || row.title,
      heading: row.title,
      blocks,
      reason,
      assetBase: /^https:\/\//i.test(assetBase)
        ? assetBase.replace(/\/$/, "")
        : "",
    }),
  };
}

export type SendOutcome = { id: string; ok: boolean; error?: string };

export function resendIdempotencyKey(notificationId: string): string {
  return `oneledger-notification/${notificationId}`;
}

export type DrainSummary = {
  configured: boolean;
  reason?: string;
  considered: number;
  sent: number;
  failed: number;
};

export function summarize(
  configured: boolean,
  considered: number,
  outcomes: SendOutcome[],
  reason?: string,
): DrainSummary {
  return {
    configured,
    ...(reason ? { reason } : {}),
    considered,
    sent: outcomes.filter((o) => o.ok).length,
    failed: outcomes.filter((o) => !o.ok).length,
  };
}
