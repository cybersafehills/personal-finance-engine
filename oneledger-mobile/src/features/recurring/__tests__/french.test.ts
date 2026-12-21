import { resetLocaleForTests } from "@/i18n";

import { dueLabel, matchedText, monthlyTotalText, recurringAmount, scheduleText } from "../display";
import { howOftenLabel, parseRecurringDraft, remindLabel, type RecurringDraft } from "../form";

jest.mock("@/api/supabase", () => ({ supabase: null }));

const base: RecurringDraft = {
  name: "Loyer", direction: "out", amount: "150 000", amountVaries: false, currency: "RWF", accountId: "a1",
  howOften: "month", custom: null, firstDate: "2026-12-05", endsOn: "", remindDaysBefore: 1, note: "",
};
const TODAY = "2026-12-18";
const amountOf = (d: Partial<RecurringDraft>) => {
  const r = parseRecurringDraft({ ...base, ...d }, TODAY);
  return "values" in r ? r.values.amount_minor : r.error;
};
const money = { amountMinor: 150000, currency: "RWF", amountVaries: false };

afterEach(() => resetLocaleForTests("en"));

describe("typing amounts in French", () => {
  beforeEach(() => resetLocaleForTests("fr"));

  it("reads a comma as the decimal mark: 12,50 € is 1 250 cents", () => {
    expect(amountOf({ amount: "12,50", currency: "EUR" })).toBe(1250);
    expect(amountOf({ amount: "1 250,5", currency: "USD" })).toBe(125050);
  });
  it("never reads 12,50 RWF as 1 250: francs have no cents, and it says so", () => {
    expect(amountOf({ amount: "12,50" })).toBe("Les montants en RWF sont des nombres entiers, comme 150 000.");
  });
  it("takes thousands written with spaces or commas", () => {
    expect(amountOf({ amount: "150 000" })).toBe(150000);
    expect(amountOf({ amount: "150\u00a0000" })).toBe(150000);
    expect(amountOf({ amount: "150,000" })).toBe(150000);
  });
  it("explains problems in French", () => {
    expect(amountOf({ amount: "" })).toBe("Saisissez le montant en chiffres, comme 150 000.");
    expect(amountOf({ name: " " })).toBe("Donnez-lui un nom, comme Loyer ou Frais de scolarité.");
  });
});

describe("typing amounts in English", () => {
  it("rejects 12.50 RWF the same way, and keeps 150,000 as thousands", () => {
    expect(amountOf({ amount: "12.50" })).toBe("RWF amounts are whole numbers, like 150,000.");
    expect(amountOf({ amount: "150,000" })).toBe(150000);
    expect(amountOf({ amount: "12.50", currency: "EUR" })).toBe(1250);
  });
});

describe("showing recurring payments in French", () => {
  beforeEach(() => resetLocaleForTests("fr"));

  it("writes amounts the French way", () => {
    expect(recurringAmount(money)).toBe("150\u00a0000\u00a0RWF");
    expect(recurringAmount({ ...money, amountVaries: true })).toBe("Environ 150\u00a0000\u00a0RWF");
    expect(monthlyTotalText({ currency: "RWF", outMinor: 160000n, inMinor: 400000n }))
      .toBe("Environ 160\u00a0000\u00a0RWF de sorties · 400\u00a0000\u00a0RWF d’entrées par mois");
  });
  it("says when it is due", () => {
    expect(dueLabel("2026-12-18", TODAY)).toBe("Dû aujourd’hui");
    expect(dueLabel("2026-12-19", TODAY, "in")).toBe("Attendu demain");
    expect(dueLabel("2026-12-22", TODAY)).toBe("Dû dans 4 jours");
    expect(dueLabel("2026-12-15", TODAY)).toBe("3 jours de retard");
    expect(dueLabel("2027-01-05", TODAY)).toBe("Dû le 5 janv.");
  });
  it("describes schedules", () => {
    expect(scheduleText({ anchorDate: "2026-12-01", cadence: "monthly", intervalCount: 1 })).toBe("Chaque mois le 1er");
    expect(scheduleText({ anchorDate: "2026-11-30", cadence: "monthly", intervalCount: 3 })).toBe("Tous les 3 mois le 30 (ou le dernier jour)");
    expect(scheduleText({ anchorDate: "2026-12-31", cadence: "monthly", intervalCount: 1 })).toBe("Chaque mois le dernier jour");
    expect(scheduleText({ anchorDate: "2026-12-21", cadence: "weekly", intervalCount: 2 })).toBe("Toutes les 2 semaines le lundi");
    expect(scheduleText({ anchorDate: "2026-08-20", cadence: "yearly", intervalCount: 1 })).toBe("Chaque année le 20 août");
  });
  it("says an arriving payment settled it", () => {
    expect(matchedText({ settledByMatch: true, lastSettledOn: "2026-12-19", direction: "out" }, "2026-12-20"))
      .toBe("Marqué payé pour le 19 déc. : un paiement correspondant est parti.");
  });
  it("labels the choices", () => {
    expect(howOftenLabel("3months")).toBe("Tous les 3 mois");
    expect(remindLabel("none")).toBe("Ne pas me le rappeler");
  });
});

describe("the same wording in English", () => {
  it("matches what the web shows", () => {
    expect(dueLabel("2027-01-05", TODAY)).toBe("Due 5 Jan");
    expect(scheduleText({ anchorDate: "2026-12-02", cadence: "monthly", intervalCount: 1 })).toBe("Every month on the 2nd");
    expect(scheduleText({ anchorDate: "2026-12-12", cadence: "monthly", intervalCount: 1 })).toBe("Every month on the 12th");
    expect(scheduleText({ anchorDate: "2026-12-21", cadence: "weekly", intervalCount: 1 })).toBe("Every week on Monday");
  });
});
