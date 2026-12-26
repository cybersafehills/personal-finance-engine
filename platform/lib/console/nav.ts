import { can, type Access } from "./permissions.ts";

// Navigation map. An item is a link only when it is BUILT (`href` set) and the
// role may use it; every other item renders as a non-interactive "Soon" entry.
// `icon` is a key into components/ui/Icon.tsx (strings, so the map can cross
// the server -> client boundary).
export type NavItem = {
  label: string;
  icon: string;
  href?: string;
  permission?: string;
  description?: string;
};
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Executive Dashboard", icon: "layout", href: "/dashboard", permission: "view_aggregate_metrics", description: "Platform-wide health, growth and queue" },
      { label: "Activity Center", icon: "activity", href: "/overview/activity", permission: "view_aggregate_metrics", description: "Every registration and administrative action" },
      { label: "Growth journey", icon: "chart", href: "/overview/growth", permission: "view_aggregate_metrics", description: "Consent-based onboarding measurements" },
      { label: "Reports & Intelligence", icon: "chart", href: "/overview/reports", permission: "view_aggregate_metrics", description: "Growth, activation funnel and plan mix" },
    ],
  },
  {
    label: "Customers",
    items: [
      { label: "Users", icon: "users", href: "/customers/users", permission: "view_customer_metadata", description: "Customer accounts (metadata only)" },
      { label: "Registrations", icon: "userplus", href: "/customers/registrations", permission: "view_customer_metadata", description: "Sign-up and verification state" },
      { label: "Waitlist", icon: "hourglass", href: "/customers/waitlist", permission: "view_waitlist", description: "Pre-launch sign-ups and where they came from" },
      { label: "Organizations", icon: "building", href: "/customers/organizations", permission: "view_customer_metadata", description: "Business workspaces" },
      { label: "Customer Support", icon: "lifebuoy", href: "/customers/support", permission: "manage_support_tickets", description: "Staff-logged tickets and escalations" },
      { label: "In-app requests", icon: "lifebuoy", href: "/customers/support/requests", permission: "handle_in_app_support", description: "Requests customers send from the app" },
    ],
  },
  {
    label: "Revenue",
    items: [
      { label: "Subscription operations", icon: "receipt", href: "/revenue/subscriptions", permission: "view_pricing", description: "Verified provider states and readiness" },
      { label: "Pricing", icon: "receipt", href: "/revenue/pricing", permission: "view_pricing", description: "Subscription list prices and their history" },
      { label: "Billing & Payments", icon: "card", href: "/revenue/billing", permission: "view_pricing", description: "Go-live readiness and provider controls" },
      { label: "Revenue Analytics", icon: "trend", href: "/revenue/analytics", permission: "view_pricing", description: "Verified subscriptions and recurring value" },
      { label: "Refunds & Reconciliation", icon: "receipt", href: "/revenue/refunds", permission: "view_pricing", description: "How provider notifications were applied" },
      { label: "Credits", icon: "gift", href: "/revenue/credits", permission: "view_credits", description: "OneLedger Credits: prices, rewards, balances and adjustments" },
    ],
  },
  {
    label: "Security",
    items: [
      { label: "Security Center", icon: "shield", href: "/security", permission: "view_audit_logs", description: "Privileged activity and access posture" },
      { label: "Access Management", icon: "key", href: "/security/access", permission: "view_staff", description: "Staff, roles and permissions" },
      { label: "Audit Logs", icon: "scroll", href: "/security/audit-logs", permission: "view_audit_logs", description: "Append-only audit trail" },
      { label: "Incidents", icon: "siren", href: "/security/incidents", permission: "review_security_incidents", description: "Declare, track and resolve incidents" },
    ],
  },
  {
    label: "Platform",
    items: [
      { label: "System Health", icon: "heart", href: "/platform/health", permission: "view_system_health", description: "Pipeline and job health" },
      { label: "Integrations", icon: "plug", href: "/platform/integrations", permission: "view_integrations", description: "Connection and sync status" },
      { label: "Communications", icon: "mail", href: "/platform/communications", permission: "view_system_health", description: "Notification and email delivery" },
      { label: "Notifications", icon: "mail", href: "/platform/notifications", permission: "view_notification_analytics", description: "Campaigns, templates, approvals and safety switches" },
      { label: "Partners & Placements", icon: "gift", href: "/platform/partners", permission: "view_partners", description: "Sponsored offers, review and where they appear" },
      { label: "USSD codes", icon: "hash", href: "/platform/ussd", permission: "view_ussd_codes", description: "Add, publish and pause the codes people dial" },
      { label: "App content", icon: "sliders", href: "/platform/app-content", permission: "view_app_content", description: "Government services, fees, codes and suggested amounts in the app" },
      { label: "Referrals", icon: "gift", href: "/platform/referrals", permission: "view_referrals", description: "Campaigns, rewards and review" },
      { label: "Launch", icon: "flag", href: "/platform/launch", permission: "view_launch", description: "End the pre-launch hold and email early sign-ups" },
      { label: "Feature Management", icon: "flag", href: "/platform/features", permission: "view_configuration", description: "Every platform switch and who can change it" },
      { label: "Configuration", icon: "sliders", href: "/platform/configuration", permission: "view_configuration", description: "Plan limits and enforcement (read-only)" },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Approvals", icon: "check", href: "/administration/approvals", permission: "view_staff", description: "Four-eyes staff access requests" },
      { label: "Administrative Actions", icon: "gavel", href: "/administration/actions", permission: "view_staff", description: "History of access decisions" },
    ],
  },
];

export type ResolvedNavItem = NavItem & { state: "link" | "soon" };
export type ResolvedNavGroup = { label: string; items: ResolvedNavItem[] };

/** Built + permitted -> link; unbuilt -> soon; built but not permitted -> omitted. */
export function resolveNav(access: Access): ResolvedNavGroup[] {
  return NAV.map((g) => ({
    label: g.label,
    items: g.items.flatMap((i): ResolvedNavItem[] => {
      if (!i.href) return [{ ...i, state: "soon" }];
      if (i.permission && !can(access, i.permission)) return [];
      return [{ ...i, state: "link" }];
    }),
  })).filter((g) => g.items.length > 0);
}

/** Longest-prefix match so /security/audit-logs beats /security. */
export function activeHref(pathname: string, groups: ResolvedNavGroup[]): string | null {
  let best: string | null = null;
  for (const g of groups) {
    for (const i of g.items) {
      if (!i.href || i.state !== "link") continue;
      if (pathname === i.href || pathname.startsWith(`${i.href}/`)) {
        if (!best || i.href.length > best.length) best = i.href;
      }
    }
  }
  return best;
}

export function breadcrumbFor(
  pathname: string,
  groups: ResolvedNavGroup[],
): { group: string; label: string } | null {
  const href = activeHref(pathname, groups);
  if (!href) return null;
  for (const g of groups) {
    const item = g.items.find((i) => i.href === href);
    if (item) return { group: g.label, label: item.label };
  }
  return null;
}
