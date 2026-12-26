import assert from "node:assert/strict";
import test from "node:test";
import { activeHref, breadcrumbFor, resolveNav } from "./nav.ts";

const owner = {
  role: "platform_owner" as const,
  permissions: ["view_aggregate_metrics", "view_audit_logs", "view_staff", "view_customer_metadata", "view_system_health"],
};
const flat = (a: Parameters<typeof resolveNav>[0]) => resolveNav(a).flatMap((g) => g.items);

test("built modules the role cannot use are omitted, never shown as links", () => {
  const items = flat({ role: "support_agent", permissions: ["view_aggregate_metrics"] });
  assert.equal(items.find((i) => i.label === "Executive Dashboard")?.state, "link");
  assert.equal(items.find((i) => i.label === "Audit Logs"), undefined);
  assert.equal(items.find((i) => i.label === "System Health"), undefined);
  assert.equal(items.find((i) => i.label === "Security Center"), undefined);
});

test("any unbuilt module is a non-interactive 'soon' entry without an href", () => {
  // Every module is built today, so this holds vacuously; it guards future 'Soon' entries.
  const soon = flat(owner).filter((i) => i.state === "soon");
  assert.ok(soon.every((i) => i.href === undefined));
});

test("longest prefix wins so /security/audit-logs does not highlight Security Center", () => {
  const groups = resolveNav(owner);
  assert.equal(activeHref("/security/audit-logs", groups), "/security/audit-logs");
  assert.equal(activeHref("/security", groups), "/security");
  assert.equal(activeHref("/customers/users/abc", groups), "/customers/users");
  assert.equal(activeHref("/nope", groups), null);
});

test("breadcrumb resolves group and label", () => {
  assert.deepEqual(breadcrumbFor("/customers/organizations", resolveNav(owner)), {
    group: "Customers",
    label: "Organizations",
  });
});

test("every nav label is unique", () => {
  const labels = flat(owner).map((i) => i.label);
  assert.equal(new Set(labels).size, labels.length);
});

test("Partners & Placements is a link only for roles holding view_partners", () => {
  const withIt = flat({ role: "platform_admin", permissions: ["view_partners"] });
  assert.equal(withIt.find((i) => i.label === "Partners & Placements")?.href, "/platform/partners");
  const without = flat({ role: "support_agent", permissions: ["view_aggregate_metrics"] });
  assert.equal(without.find((i) => i.label === "Partners & Placements"), undefined);
});

test("Waitlist is a link only for roles holding view_waitlist", () => {
  const withIt = flat({ role: "platform_admin", permissions: ["view_waitlist"] });
  assert.equal(withIt.find((i) => i.label === "Waitlist")?.href, "/customers/waitlist");
  const without = flat({ role: "support_agent", permissions: ["view_customer_metadata"] });
  assert.equal(without.find((i) => i.label === "Waitlist"), undefined);
});

test("Pricing is a link only for roles holding view_pricing", () => {
  const withIt = flat({ role: "finance_admin", permissions: ["view_pricing"] });
  assert.equal(withIt.find((i) => i.label === "Pricing")?.href, "/revenue/pricing");
  const without = flat({ role: "support_agent", permissions: ["view_aggregate_metrics"] });
  assert.equal(without.find((i) => i.label === "Pricing"), undefined);
});

test("in-app requests need their own permission: a ticket manager without it does not see the queue", () => {
  const admin = { role: "platform_admin" as const, permissions: ["manage_support_tickets", "view_customer_metadata"] };
  assert.equal(flat(admin).find((i) => i.label === "Customer Support")?.state, "link");
  assert.equal(flat(admin).find((i) => i.label === "In-app requests"), undefined);
  const agent = { role: "support_agent" as const, permissions: ["manage_support_tickets", "handle_in_app_support"] };
  assert.equal(flat(agent).find((i) => i.label === "In-app requests")?.href, "/customers/support/requests");
  const groups = resolveNav(agent);
  assert.equal(activeHref("/customers/support/requests/abc", groups), "/customers/support/requests");
  assert.equal(activeHref("/customers/support/abc", groups), "/customers/support");
});

test("USSD codes is a link only for roles holding view_ussd_codes", () => {
  const withIt = flat({ role: "support_agent", permissions: ["view_ussd_codes"] });
  assert.equal(withIt.find((i) => i.label === "USSD codes")?.href, "/platform/ussd");
  assert.equal(flat(owner).find((i) => i.label === "USSD codes"), undefined);
});

test("App content is a link only for roles holding view_app_content", () => {
  const withIt = flat({ role: "support_agent", permissions: ["view_app_content"] });
  assert.equal(withIt.find((i) => i.label === "App content")?.href, "/platform/app-content");
  assert.equal(flat({ role: "support_agent", permissions: [] }).find((i) => i.label === "App content")?.href, undefined);
});
