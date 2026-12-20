import { resetLocaleForTests, setLocale } from "@/i18n";
import en from "@/i18n/messages/en";
import fr from "@/i18n/messages/fr";
import { settleAttempt } from "@/features/credits/attempt";
import { activityLabel, statementCost } from "@/features/credits/summary";
import { lenderPeriodLabel } from "@/features/lender-summary/parse";
import { assessmentPeriodLabel } from "@/features/ai-assessment/parse";
import { subscriptionDisclosure } from "@/features/plan/disclosure";
import { compareRow, compareValue, planBenefits, tierLabel } from "@/features/plan/words";
import { visibleGroups } from "@/features/more/groups";
import { CATEGORIES } from "@/features/plan/catalog";

// The plan and credits words (catalog block `paid`) in French.

afterEach(() => resetLocaleForTests());

/** Every string leaf of an object, with its path. */
function leaves(o: unknown, path = ""): [string, string][] {
  if (typeof o === "string") return [[path, o]];
  if (typeof o === "function") return [];
  if (o && typeof o === "object") return Object.entries(o).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [];
}

it("translates every word of the block; only product names and shared words stay the same", () => {
  const same = new Set(["OneLedger", "Personal", "Business", "Personal Plus", "Standard", "Transactions", "Free"]);
  const frLeaves = new Map(leaves(fr.paid));
  const untranslated = leaves(en.paid).filter(([k, v]) => frLeaves.get(k) === v && !same.has(v));
  expect(untranslated).toEqual([]);
});

it("names every row and value of the feature comparison", () => {
  for (const c of CATEGORIES) {
    expect(Object.keys(en.paid.compare.titles)).toContain(c.title);
    for (const row of c.rows) {
      expect(Object.keys(en.paid.compare.rows)).toContain(row.name);
      for (const plan of ["free", "personal", "vip", "business"] as const) {
        const v = row[plan];
        if (typeof v === "string" && !/^[\d,]+(\/month)?$/.test(v)) expect(Object.keys(en.paid.compare.values)).toContain(v);
      }
    }
  }
});

describe("in French", () => {
  beforeEach(() => setLocale("fr", { persist: false }));

  it("prices and ledger lines", () => {
    const quote = { service: "pdf_statement", label: "x", enabled: true, plan: "free", funding: "credits", creditCost: 5, balance: 1, allowanceIncluded: null, allowanceUsed: 0, periodResetsAt: "" } as const;
    expect(statementCost({ ok: true, quote, description: "", payable: true }).line).toBe("Coûte 5\u00a0crédits. Vous avez 1\u00a0crédit.");
    const a = { id: 1, createdAt: "", entryType: "commit", amount: -5, origin: null, service: "pdf_statement", byStaff: false, note: null };
    expect(activityLabel(a, [])).toBe("Débités pour Relevé PDF standard");
  });

  it("periods with French month names", () => {
    expect(lenderPeriodLabel({ months: 6, periodStart: "2026-06-01", periodEnd: "2026-11-30" })).toBe("juin 2026 – nov. 2026 · 6\u00a0mois");
    expect(assessmentPeriodLabel({ periodStart: "2026-11-18", periodEnd: "2026-12-17" })).toBe("18 nov. – 17 déc. 2026");
  });

  it("paid request messages", () => {
    const parse = () => ({ ok: true as const, value: 1 });
    const n = settleAttempt({ kind: "network" }, parse, "The AI assessment", "aiAssessment");
    expect(!n.ok && n.message).toBe("Nous n'avons pas reçu de réponse. Vérifiez votre connexion et réessayez. Vous ne serez pas facturé deux fois.");
    const r = settleAttempt({ kind: "unconfigured" }, parse, "The AI assessment", "aiAssessment");
    expect(!r.ok && r.message).toBe("L'évaluation par IA n'est pas encore disponible.");
  });

  it("the subscription terms, plan names and benefits", () => {
    const d = subscriptionDisclosure({ plan: "personal", interval: "yearly" }, { price: "11,99\u00a0$", currencyCode: "USD", trialDays: 7 } as never);
    expect(d.headline).toBe("7\u00a0jours offerts, puis 11,99\u00a0$ par an. Renouvelé jusqu'à résiliation.");
    expect(d.details[0]).toBe("OneLedger Personal, abonnement annuel pour cet Espace.");
    expect(d.details[2]).toContain("chaque année");
    expect(tierLabel("free")).toBe("Free");
    expect(planBenefits("business")[0]).toBe("Approbations et rapprochement d'entreprise");
    expect(compareRow("Active budgets")).toBe("Budgets actifs");
    expect(compareValue("12/month")).toBe("12/mois");
    expect(compareValue("Unlimited")).toBe("Illimité");
  });

  it("the More entries for credits work", () => {
    const docs = visibleGroups({ credits: true, lenderSummary: true, aiAssessment: true }).flatMap((g) => g.links);
    expect(docs.find((l) => l.route === "/credits")?.label).toBe("Crédits");
    expect(docs.find((l) => l.route === "/lender-summary")?.label).toBe("Résumé pour prêteur");
    expect(docs.find((l) => l.route === "/ai-assessment")?.label).toBe("Évaluer mes finances");
  });
});
