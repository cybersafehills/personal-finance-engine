import { resetLocaleForTests, setLocale } from "@/i18n";
import { planInclusions } from "../inclusions";

afterEach(() => resetLocaleForTests());

const texts = (plan: "personal" | "vip" | "business") => planInclusions(plan).map(i => i.text);

it("lists what Personal includes, from the pricing policy", () => {
  expect(texts("personal").slice(0, 3)).toEqual(["Up to 5 wallets", "5 budgets · 3 savings goals", "250 credits a month for reports and statements"]);
  expect(texts("personal")).toContain("Unlimited transaction history");
});

it("adds sharing and forecasting on Personal Plus, and team tools on Business", () => {
  expect(texts("vip")).toEqual(expect.arrayContaining(["Unlimited wallets, budgets and savings goals", "Share with up to 5 people", "Cash-flow forecasting", "Shared Space with a partner or family"]));
  expect(texts("vip")).toContain("1,200 credits a month for reports and statements");
  expect(texts("business")).toEqual(expect.arrayContaining(["Up to 3 people, including you", "Business cash-flow analysis and summaries", "Role-based access"]));
  expect(texts("business").join(" ")).toMatch(/^.*2,500 credits a month/);
});

it("sells only what this app can open: website-only features are left out, in both languages", () => {
  const all = () => (["personal", "vip", "business"] as const).flatMap(texts).join("\n");
  expect(all()).not.toMatch(/approval|reconcil|accountant|pack|review and matching/i);
  expect(texts("business")).toContain("2,500 credits a month for reports and statements");
  // Build 4 cannot read a bill, and AI Insights is not open to everyone: neither is sold.
  expect(all()).not.toMatch(/invoice|scan|AI Insights/i);
  setLocale("fr", { persist: false });
  expect(all()).not.toMatch(/approbation|rapprochement|comptable|dossier|facture|analyses IA/i);
});

it("never lists something a plan does not include", () => {
  for (const plan of ["personal", "vip", "business"] as const) for (const t of texts(plan)) expect(t).not.toMatch(/\b0\b|not included/i);
  expect(texts("personal")).not.toContain("Cash-flow forecasting");
});

it("speaks French", () => {
  setLocale("fr", { persist: false });
  expect(texts("personal").slice(0, 3)).toEqual(["Jusqu'à 5 portefeuilles", "5 budgets · 3 objectifs d'épargne", "250\u00a0crédits par mois pour les rapports et les relevés"]);
});
