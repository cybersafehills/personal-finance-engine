import "server-only";
import { getResendClient } from "./resend";
import { recordEmailSend } from "./email-log";
import { formatRwf, formatSignedRwf } from "./format";
import { foldEmailImage } from "./brand/fold";
import {
  type Block,
  EMAIL_ASSET_ORIGIN,
  type EmailOptions,
  esc,
  renderEmail,
  renderText,
} from "./email/layout";
import { isFoldEnabled } from "./brand/flags";
import { CONTACT_EMAIL } from "../shared/company";
import { linkEmail } from "./partners/link-email";

// Every function here is best-effort: a failed or skipped send is logged
// and swallowed, never thrown back to the caller. None of these emails
// are load-bearing for the flow that triggers them (an invite still
// works via its link even if the email never arrives; a sign-in still
// succeeds even if its notification doesn't send) - only the delivery
// itself is Resend's job, not the underlying feature's correctness.

type SendResult = { ok: true; providerMessageId: string | null } | {
  ok: false;
  errorCode: string;
};

/** Recipient domain only - never log a full recipient address. */
function recipientDomain(to: string): string {
  const at = to.lastIndexOf("@");
  return at >= 0 ? to.slice(at + 1).toLowerCase() : "(none)";
}

/**
 * One structured line per send attempt, safe to ship to logs: subject,
 * recipient *domain* (not the address), outcome, and the Resend message
 * id or a short error tag. A failed invite / confirmation is invisible
 * without this (every send here is otherwise best-effort and swallowed).
 */
function logSend(
  subject: string,
  to: string,
  outcome: "sent" | "skipped" | "failed",
  detail: { messageId?: string | null; code?: string },
): void {
  const parts = [
    `outcome=${outcome}`,
    `domain=${recipientDomain(to)}`,
    `subject=${JSON.stringify(subject)}`,
  ];
  if (detail.messageId) parts.push(`messageId=${detail.messageId}`);
  if (detail.code) parts.push(`code=${detail.code}`);
  const line = `[email-send] ${parts.join(" ")}`;
  if (outcome === "sent") console.info(line);
  else console.error(line);
}

/**
 * `text` is optional (existing short notification emails don't bother -
 * Resend/mail clients synthesize a reasonable plain-text view from html
 * when it's omitted) but the daily report email always supplies one
 * explicitly (master prompt §24/§55: HTML + a genuine plain-text
 * alternative), since it's long enough that an auto-stripped fallback
 * would read poorly.
 */
type SendMeta = { category: string; workspaceId?: string | null; idempotencyKey?: string; replyTo?: string };

async function send(
  to: string,
  subject: string,
  html: string,
  text?: string,
  meta: SendMeta = { category: "other" },
): Promise<SendResult> {
  const domain = recipientDomain(to);
  const audit = (
    outcome: "sent" | "skipped" | "failed",
    extra: { providerMessageId?: string | null; errorCode?: string | null },
  ) =>
    void recordEmailSend({
      outcome,
      category: meta.category,
      recipientDomain: domain,
      workspaceId: meta.workspaceId ?? null,
      ...extra,
    });

  const client = getResendClient();
  if (!client) {
    console.error(
      `Skipped sending "${subject}" to ${to}: RESEND_API_KEY is not set.`,
    );
    logSend(subject, to, "skipped", { code: "missing_api_key" });
    audit("skipped", { errorCode: "missing_api_key" });
    return { ok: false, errorCode: "provider_not_configured" };
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!fromEmail) {
    console.error(
      `Skipped sending "${subject}" to ${to}: RESEND_FROM_EMAIL is not set. ` +
        "Resend's onboarding@resend.dev sandbox sender only delivers to " +
        "your own verified Resend account email, not real recipients - " +
        "verify a domain in Resend and set RESEND_FROM_EMAIL to an " +
        "address on it.",
    );
    logSend(subject, to, "skipped", { code: "missing_from" });
    audit("skipped", { errorCode: "missing_from" });
    return { ok: false, errorCode: "provider_not_configured" };
  }

  try {
    const { data, error } = await client.emails.send({
      from: fromEmail,
      to,
      subject,
      html,
      text,
      ...(meta.replyTo ? { replyTo: meta.replyTo } : {}),
    }, meta.idempotencyKey ? { idempotencyKey: meta.idempotencyKey } : undefined);
    if (error) throw error;
    logSend(subject, to, "sent", { messageId: data?.id ?? null });
    audit("sent", { providerMessageId: data?.id ?? null });
    return { ok: true, providerMessageId: data?.id ?? null };
  } catch (error) {
    console.error(`Failed sending "${subject}" to ${to}:`, error);
    const code = error instanceof Error && error.name
      ? error.name
      : "send_failed";
    logSend(subject, to, "failed", { code });
    audit("failed", { errorCode: code });
    return { ok: false, errorCode: "send_failed" };
  }
}

/** The https origin images are served from; empty when SITE_URL is local or unset, so mail never shows a broken picture. */
function assetBase(): string {
  if (!/^https:\/\//i.test(process.env.SITE_URL ?? "")) return "";
  return (process.env.EMAIL_ASSET_BASE ?? "").replace(/\/$/, "") ||
    EMAIL_ASSET_ORIGIN;
}

/** Renders one email in the shared layout, with its plain-text twin. */
function compose(
  spec: {
    subject: string;
    preheader: string;
    heading: string;
    blocks: Block[];
    reason: string;
    mascot?: EmailOptions["mascot"] | null;
  },
): { html: string; text: string } {
  return {
    html: renderEmail({
      preheader: spec.preheader,
      heading: spec.heading,
      blocks: spec.blocks,
      reason: spec.reason,
      assetBase: assetBase(),
      mascot: spec.mascot ?? undefined,
    }),
    text: renderText(spec.heading, spec.blocks, spec.reason),
  };
}

export async function sendInviteEmail(params: {
  to: string;
  workspaceName: string;
  role: string;
  link: string;
  /** The inviting user's email, named in the body when available. */
  invitedByEmail?: string | null;
  /** For the email_send_log row; not shown to the recipient. */
  workspaceId?: string | null;
}): Promise<{ ok: boolean }> {
  const roleText = params.role === "admin"
    ? "an admin"
    : `a ${esc(params.role)}`;
  const workspace = esc(params.workspaceName);
  const who = params.invitedByEmail
    ? `<strong>${esc(params.invitedByEmail)}</strong> invited you`
    : "You've been invited";
  const subject = `You've been invited to ${params.workspaceName}`;
  const { html, text } = compose({
    subject,
    preheader: `Join ${params.workspaceName} on OneLedger.`,
    heading: `Join ${params.workspaceName}`,
    blocks: [
      {
        type: "p",
        html: `${who} to join <strong>${workspace}</strong> as ${roleText}.`,
      },
      {
        type: "button",
        label: "Accept the invitation",
        href: esc(params.link),
      },
      { type: "small", html: "This invitation expires in 7 days." },
      {
        type: "note",
        html: "Not expecting this? You can safely ignore this email.",
      },
    ],
    reason:
      "You're getting this because someone invited this address to a OneLedger workspace.",
    mascot: foldEmailImage("invite", assetBase(), isFoldEnabled(), 0),
  });
  const result = await send(params.to, subject, html, text, {
    category: "invite",
    workspaceId: params.workspaceId ?? null,
  });
  return { ok: result.ok };
}

/**
 * Sent in place of the confirmation email while the pre-launch hold is on
 * (lib/prelaunch.ts). Tells the person their account is saved and that we
 * will email them when OneLedger opens. No date: opening is a manual switch.
 * Best-effort like every send here.
 */
export async function sendPrelaunchWelcomeEmail(to: string): Promise<{ ok: boolean }> {
  const subject = "You're in - OneLedger is launching soon";
  const { html, text } = compose({
    subject,
    preheader: "Your account is saved. We'll email you the moment OneLedger opens.",
    heading: "Launching soon",
    blocks: [
      {
        type: "p",
        html:
          "Thanks for creating your OneLedger account. We're still putting the finishing touches on the apps, so you can't sign in just yet.",
      },
      {
        type: "p",
        html:
          "Your account is saved. We'll email you the moment it opens, and there's nothing else you need to do until then.",
      },
      {
        type: "note",
        html:
          "Didn't sign up? You can safely ignore this email. Nothing is used until you confirm your address.",
      },
    ],
    reason:
      "You're getting this because someone created a OneLedger account with this address.",
  });
  const result = await send(to, subject, html, text, {
    category: "prelaunch_welcome",
  });
  return { ok: result.ok };
}

export async function sendNewSignInEmail(to: string): Promise<void> {
  const base = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  const { html, text } = compose({
    subject: "New sign-in to your account",
    preheader: "Your OneLedger account was just signed in to.",
    heading: "New sign-in to your account",
    blocks: [
      {
        type: "p",
        html:
          "Your OneLedger account was just signed in to. If that was you, there's nothing to do.",
      },
      {
        type: "note",
        warn: true,
        html: "If it wasn't you, reset your password right away.",
      },
      ...(base
        ? [
          {
            type: "button",
            label: "Reset my password",
            href: `${base}/auth/reset-password`,
          } as Block,
        ]
        : []),
    ],
    reason: "This is a security notice for your OneLedger account.",
  });
  await send(to, "New sign-in to your account", html, text, {
    category: "sign_in",
  });
}

export async function sendTwoStepRemovedEmail(to: string): Promise<void> {
  const base = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  const subject = "Two-step verification was removed from your account";
  const { html, text } = compose({
    subject,
    preheader: "Your authenticator apps were removed.",
    heading: "Two-step verification is off",
    blocks: [
      {
        type: "p",
        html:
          "A recovery step was used on your OneLedger account, so its authenticator apps were removed. Set up two-step verification again to protect your account.",
      },
      {
        type: "note",
        warn: true,
        html: "If this wasn't you, reset your password right away and contact OneLedger Support.",
      },
      ...(base
        ? [
          {
            type: "button",
            label: "Reset my password",
            href: `${base}/auth/reset-password`,
          } as Block,
        ]
        : []),
    ],
    reason: "This is a security notice for your OneLedger account.",
  });
  await send(to, subject, html, text, { category: "security" });
}

export async function sendLockoutAlertEmail(to: string): Promise<void> {
  const base = (process.env.SITE_URL ?? "").replace(/\/$/, "");
  const { html, text } = compose({
    subject: "Repeated failed sign-in attempts on your account",
    preheader: "We paused sign-ins after several failed tries.",
    heading: "Sign-in paused for a few minutes",
    blocks: [
      {
        type: "p",
        html:
          "We blocked further sign-in attempts on your account after several failed tries in a short time.",
      },
      { type: "p", html: "If that was you, wait a few minutes and try again." },
      {
        type: "note",
        warn: true,
        html:
          "If it wasn't you, your password may be compromised. Reset it now.",
      },
      ...(base
        ? [
          {
            type: "button",
            label: "Reset my password",
            href: `${base}/auth/reset-password`,
          } as Block,
        ]
        : []),
    ],
    reason: "This is a security notice for your OneLedger account.",
  });
  await send(
    to,
    "Repeated failed sign-in attempts on your account",
    html,
    text,
    { category: "lockout" },
  );
}

export type DailyReportEmailResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; errorCode: string };

/**
 * Renders and sends the morning report email. Takes only already-computed
 * numbers/strings from a persisted report_runs.report_payload
 * (web/lib/report-generation.ts / report-math.ts) - this function performs
 * no financial calculation of its own (master prompt §24: the email is a
 * renderer of the structured snapshot, never an independent calculator).
 *
 * Deliberately no PDF attachment (master prompt §38/§26.3 architecture
 * decision) - a short summary plus a link to the full in-app report.
 * Includes a genuine plain-text alternative (not Resend's auto-stripped
 * html fallback) since this email is long enough for that to read poorly.
 */
export async function sendDailyReportEmail(params: {
  to: string;
  dateLabel: string;
  reportUrl: string;
  closingBalanceRwf: number | null;
  /** Recorded activity was added to the last balance known. */
  closingBalanceEstimated?: boolean;
  moneyReceivedRwf: number;
  moneySpentRwf: number;
  feesRwf: number;
  netMovementRwf: number;
  /** Pre-formatted one-line budget observations, e.g. "Essentials: 82% of target used." Empty when no active budget. */
  budgetSummaryLines: string[];
  /** Pre-formatted one-line alert sentences (from report-math.ts's deterministic alerts). Empty when nothing notable. */
  watchOutLines: string[];
  /** For the email_send_log row; not shown to the recipient. */
  workspaceId?: string | null;
}): Promise<DailyReportEmailResult> {
  const closingBalanceText = params.closingBalanceRwf !== null
    ? formatRwf(params.closingBalanceRwf)
    : "—";

  // Fold appears only on a calm report: the brand rules drop it whenever there is a warning.
  const fold = foldEmailImage(
    "daily_report",
    assetBase(),
    isFoldEnabled(),
    params.watchOutLines.length,
  );
  const blocks: Block[] = [
    { type: "p", html: "Good morning. Here is how yesterday went." },
    {
      type: "rows",
      rows: [
        {
          label: params.closingBalanceEstimated ? "Closing balance (estimated)" : "Closing balance",
          value: closingBalanceText,
          strong: true,
        },
        { label: "Money received", value: formatRwf(params.moneyReceivedRwf) },
        { label: "Money spent", value: formatRwf(params.moneySpentRwf) },
        { label: "Fees", value: formatRwf(params.feesRwf) },
        {
          label: "Net movement",
          value: formatSignedRwf(params.netMovementRwf),
          strong: true,
        },
      ],
    },
    {
      type: "list",
      title: "Budget status",
      items: params.budgetSummaryLines.map(esc),
    },
    { type: "list", title: "Watch-outs", items: params.watchOutLines.map(esc) },
    { type: "button", label: "View full report", href: esc(params.reportUrl) },
  ];
  const reason =
    "This is your automated OneLedger daily report. Change or stop it any time in Settings, Daily reports.";
  const { html, text } = compose({
    subject: `Your OneLedger report for ${params.dateLabel}`,
    preheader: `Closing balance ${closingBalanceText}. Net movement ${
      formatSignedRwf(params.netMovementRwf)
    }.`,
    heading: `Yesterday at a glance: ${params.dateLabel}`,
    blocks,
    reason,
    mascot: fold,
  });

  const result = await send(
    params.to,
    `Your OneLedger report for ${params.dateLabel}`,
    html,
    text,
    { category: "daily_report", workspaceId: params.workspaceId ?? null },
  );
  return result.ok
    ? { ok: true, providerMessageId: result.providerMessageId }
    : { ok: false, errorCode: result.errorCode };
}

/**
 * A scheduled statement is ready — a LINK only, never the document or any
 * financial figure (master prompt section 26). Sent by the statement-jobs
 * worker after a scheduled stub flips to 'ready'.
 */
export async function sendScheduledStatementEmail(params: {
  to: string;
  periodLabel: string;
  statementUrl: string;
  workspaceId?: string | null;
}): Promise<{ ok: boolean }> {
  const { html, text } = compose({
    subject: `Your scheduled statement: ${params.periodLabel}`,
    preheader: `Your statement for ${params.periodLabel} is ready.`,
    heading: "Your statement is ready",
    blocks: [
      {
        type: "p",
        html: `Your scheduled statement for <strong>${
          esc(params.periodLabel)
        }</strong> is ready to view.`,
      },
      {
        type: "button",
        label: "View statement",
        href: esc(params.statementUrl),
      },
      {
        type: "note",
        html:
          "No financial details are included in this email. Sign in to see the statement.",
      },
    ],
    reason:
      "This is an automated message from a statement schedule. Manage or remove it under Reports, Statements.",
    mascot: foldEmailImage(
      "scheduled_statement",
      assetBase(),
      isFoldEnabled(),
      0,
    ),
  });

  return await send(
    params.to,
    `Your scheduled statement: ${params.periodLabel}`,
    html,
    text,
    {
      category: "scheduled_statement",
      workspaceId: params.workspaceId ?? null,
    },
  );
}

/** The code that completes a Support-approved reset. False if it was not sent. */
export async function sendTwoStepResetCodeEmail(to: string, code: string): Promise<boolean> {
  const subject = "Your OneLedger two-step reset code";
  const { html, text } = compose({
    subject,
    preheader: "Enter this code to finish the reset. It lasts 10 minutes.",
    heading: "Finish your two-step reset",
    blocks: [
      { type: "p", html: `Your code is <strong>${code.replace(/\D/g, "")}</strong>. It lasts 10 minutes.` },
      {
        type: "note",
        warn: true,
        html:
          "Never give this code to anyone, including someone who says they are from OneLedger. If you didn't ask for it, reset your password right away and contact OneLedger Support.",
      },
    ],
    reason: "This is a security notice for your OneLedger account.",
  });
  return (await send(to, subject, html, text, { category: "security" })).ok;
}

const RESET_NOTICES = {
  phone_primary_changed: ["Your primary mobile number changed", "The primary mobile number used for your OneLedger payment preferences changed."],
  phone_association_changed: ["A verified mobile number was removed", "A mobile number associated with your OneLedger account is no longer verified. Review your mobile numbers in Settings."],
  reset_requested: [
    "A two-step reset was requested for your account",
    "OneLedger Support has asked for your account's two-step verification to be reset. A second staff member must check it before it can be used.",
  ],
  reset_approved: [
    "A two-step reset was approved for your account",
    "OneLedger Support approved a reset of your account's two-step verification. To finish it, sign in within 24 hours; we will email you a code.",
  ],
  reset_withdrawn: [
    "A two-step reset for your account was withdrawn",
    "The reset of your account's two-step verification was withdrawn and can no longer be used.",
  ],
} as const;

export type ResetNoticeKind = keyof typeof RESET_NOTICES;

export async function sendTwoStepResetNoticeEmail(to: string, kind: ResetNoticeKind, noticeId?: string): Promise<boolean> {
  const [subject, body] = RESET_NOTICES[kind];
  const { html, text } = compose({
    subject,
    preheader: subject,
    heading: subject,
    blocks: [
      { type: "p", html: body },
      {
        type: "note",
        warn: true,
        html: "If you did not expect this change, reset your password and contact OneLedger Support.",
      },
    ],
    reason: "This is a security notice for your OneLedger account.",
  });
  return (await send(to, subject, html, text, { category: "security", idempotencyKey: noticeId ? `security-notice/${noticeId}` : undefined })).ok;
}

/**
 * Tells our own team mailbox that an advertiser wrote in or submitted an ad.
 * Everything in `rows` came from a stranger, so it is escaped here (the layout
 * trusts row markup) and nothing in it is turned into a link.
 */
export async function sendPartnerTeamNotice(params: {
  subject: string;
  heading: string;
  rows: { label: string; value: string }[];
  consolePath: string;
}): Promise<void> {
  const { html, text } = compose({
    subject: params.subject,
    preheader: params.heading,
    heading: params.heading,
    blocks: [
      { type: "rows", rows: params.rows.map((r) => ({ label: r.label, value: esc(r.value) })) },
      { type: "button", label: "Open the console", href: `https://platform.oneledger.me${params.consolePath}` },
    ],
    reason: "You get this because it is sent to OneLedger's advertising contact.",
    mascot: null,
  });
  await send(CONTACT_EMAIL, params.subject, html, text, { category: "partner_notice" });
}

/** An advertiser's private link, sent by staff from the console. Replies reach the contact mailbox. */
export async function sendPartnerLinkEmail(params: {
  to: string;
  advertiser: string;
  contact: string | null;
  url: string;
  expiresAt: string;
}): Promise<{ ok: boolean }> {
  const spec = linkEmail(params);
  const { html, text } = compose({ ...spec, mascot: null });
  const result = await send(params.to, spec.subject, html, text, { category: "partner_link", replyTo: CONTACT_EMAIL });
  return { ok: result.ok };
}
