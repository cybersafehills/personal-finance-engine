// Turns the raw console_platform_controls() payload into the rows the Feature
// Management and Configuration pages show. Pure and tested. Nothing here writes:
// where a switch can be changed in the console, `manageHref` points to the page
// that owns that (audited) action; otherwise `managedBy` says it is a release action.
import { humanizeAction } from "../format.ts";

export type Controls = {
  generated_at: string;
  notification_controls: { key: string; enabled: boolean; limit: number | null; note: string | null; updated_at: string }[];
  partner_delivery: boolean | null;
  plan_enforcement: boolean | null;
  provider_controls: { provider: string; enabled: boolean; reconcile_entitlements: boolean }[];
  referral_campaigns: { total: number; enabled: number };
  growth_presentations: Record<string, number>;
  plan_limit_rules: { plan: string; kind: string; max_count: number }[];
  plan_assignments: { plan: string; workspaces: number }[];
  support_channels?: { key: string; enabled: boolean }[];
};

export type Feature = {
  key: string;
  area: string;
  label: string;
  on: boolean;
  detail: string;
  managedBy: "console" | "release";
  manageHref?: string;
};

const NOTIFICATION_LABELS: Record<string, string> = {
  engagement: "Optional notifications (master switch)",
  engagement_push: "Push for optional notifications",
  engagement_weekly_cap: "Weekly cap per customer",
  subscription_notifications: "Subscription notifications",
  "capability.mobile_money_pay": "Mobile Money pay verified",
  "capability.subscription_billing": "Subscription billing verified",
};
const PROVIDERS: Record<string, string> = { apple: "Apple", google: "Google Play", irembo: "Irembo" };

export function buildFeatures(c: Controls): Feature[] {
  const out: Feature[] = [];
  for (const n of c.notification_controls) {
    out.push({
      key: `notification:${n.key}`, area: "Notifications",
      label: NOTIFICATION_LABELS[n.key] ?? humanizeAction(n.key), on: n.enabled,
      detail: [n.limit !== null ? `limit ${n.limit}` : null, n.note].filter(Boolean).join(" · ") || "No note recorded",
      managedBy: "console", manageHref: "/platform/notifications",
    });
  }
  if (c.partner_delivery !== null) {
    out.push({ key: "partners", area: "Partners", label: "Sponsored offers delivery", on: c.partner_delivery,
      detail: "Whether approved offers are shown to customers. Offers are fictional until real ones are approved.", managedBy: "console", manageHref: "/platform/partners" });
  }
  for (const p of c.provider_controls) {
    out.push({ key: `provider:${p.provider}`, area: "Billing", label: `${PROVIDERS[p.provider] ?? p.provider} subscription processing`, on: p.enabled,
      detail: p.enabled ? (p.reconcile_entitlements ? "Verified payments update plans" : "Events recorded; plans are not changed") : "Not receiving or verifying purchases", managedBy: "release", manageHref: "/revenue/billing" });
  }
  if (c.plan_enforcement !== null) {
    out.push({ key: "plan_enforcement", area: "Plans", label: "Plan limit enforcement", on: c.plan_enforcement,
      detail: "Blocks creating one more wallet, budget or goal past a plan's allowance. Never deletes or hides anything.", managedBy: "release", manageHref: "/platform/configuration" });
  }
  const SUPPORT: Record<string, [string, string]> = {
    whatsapp_inbound: ["WhatsApp support: receive messages", "Creates tickets from customer messages. Off means nothing is stored."],
    whatsapp_outbound: ["WhatsApp support: send replies", "Lets staff replies and templates leave the outbox."],
    whatsapp_autoreply: ["WhatsApp support: acknowledgement", "One automatic acknowledgement per conversation."],
  };
  for (const s of c.support_channels ?? []) {
    const [label, detail] = SUPPORT[s.key] ?? [humanizeAction(s.key), ""];
    out.push({ key: `support:${s.key}`, area: "Support", label, on: s.enabled, detail, managedBy: "console", manageHref: "/customers/support" });
  }
  out.push({ key: "referrals", area: "Growth", label: "Referral campaign", on: c.referral_campaigns.enabled > 0,
    detail: `${c.referral_campaigns.enabled} of ${c.referral_campaigns.total} campaigns running. The Platform Owner starts one.`, managedBy: "console", manageHref: "/platform/referrals" });
  const active = c.growth_presentations.active ?? 0;
  out.push({ key: "growth", area: "Growth", label: "Onboarding presentation experiment", on: active > 0,
    detail: active ? "One approved presentation is live" : `No live experiment (${c.growth_presentations.draft ?? 0} drafts)`, managedBy: "console", manageHref: "/overview/growth" });
  return out;
}

export type LimitMatrixRow = { plan: string; wallets: number | null; budgets: number | null; goals: number | null; workspaces: number };

/** One row per plan that has workspaces or rules. A missing rule is null = "not decided", never unlimited. */
export function limitMatrix(c: Controls): LimitMatrixRow[] {
  const plans = new Set([...c.plan_assignments.map((a) => a.plan), ...c.plan_limit_rules.map((r) => r.plan)]);
  const order = ["free", "personal_plus", "household", "business"];
  return [...plans].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((plan) => {
    const get = (kind: string) => c.plan_limit_rules.find((r) => r.plan === plan && r.kind === kind)?.max_count ?? null;
    return { plan, wallets: get("wallets"), budgets: get("budgets"), goals: get("goals"), workspaces: c.plan_assignments.find((a) => a.plan === plan)?.workspaces ?? 0 };
  });
}
