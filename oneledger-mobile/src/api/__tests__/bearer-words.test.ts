import { failureForOutcome, failureForStatus } from "@/api/bearer";
import { resetLocaleForTests, setLocale } from "@/i18n/store";

jest.mock("@/api/supabase", () => ({ supabase: null }));

afterEach(() => resetLocaleForTests());

// Every name the app hands api/bearer.ts today (see the callers of failureForStatus / failureForOutcome).
const NAMES = [
  "The full inbox", "Your budget", "Insights", "These transactions", "Your wallets", "People and merchants", "This person",
  "Your statements", "That statement", "that statement", "Payments", "That payment", "Your rules", "Bills", "That document",
  "Your categories", "Your reports", "That report", "That", "That code", "Save On", "Payment requests", "Invitations",
  "The token", "Documents", "That split", "Your savings",
];

describe("api/bearer words", () => {
  it("keeps the English sentences exactly", () => {
    expect(failureForStatus(403, "Bills", { error: "plan_feature_unavailable" })).toEqual({ reason: "unavailable", message: "Bills isn't included in this Space's plan.", plan: true });
    expect(failureForStatus(403, "Bills", { error: "plan_custom_period_unavailable" }).message).toBe("Choosing your own dates isn't included in this Space's plan. Pick one of the other periods.");
    expect(failureForStatus(404, "Your budget")).toEqual({ reason: "unavailable", message: "Your budget isn't available yet." });
    expect(failureForStatus(401, "Your budget")).toEqual({ reason: "unauthorized", message: "Please sign in again." });
    expect(failureForStatus(403, "Your budget")).toEqual({ reason: "mfa_required", message: "Finish two-step verification to see your budget." });
    expect(failureForStatus(500, "Your budget")).toEqual({ reason: "error", message: "Couldn't load your budget. Check your connection and try again." });
    expect(failureForOutcome({ kind: "unconfigured" }, "That")).toEqual({ reason: "unavailable", message: "That isn't available yet." });
    expect(failureForOutcome({ kind: "no_session" }, "That")).toEqual({ reason: "unauthorized", message: "Please sign in again." });
    expect(failureForOutcome({ kind: "space_unsupported" }, "Bills")).toEqual({ reason: "unavailable", message: "Bills can't be shown for this Space yet." });
    expect(failureForOutcome({ kind: "network" }, "That")).toEqual({ reason: "error", message: "Couldn't load that. Check your connection and try again." });
  });

  it("writes French, naming the thing in French too", () => {
    setLocale("fr", { persist: false });
    expect(failureForStatus(404, "Your budget").message).toBe("Pas encore disponible\u00a0: votre budget.");
    expect(failureForStatus(500, "That").message).toBe("Impossible de charger ceci. Vérifiez votre connexion et réessayez.");
    expect(failureForStatus(401, "That").message).toBe("Veuillez vous reconnecter.");
    expect(failureForOutcome({ kind: "space_unsupported" }, "Bills").message).toBe("Impossible d'afficher les factures pour cet Espace pour le moment.");
    for (const name of NAMES) {
      for (const status of [403, 404, 500]) {
        const message = failureForStatus(status, name, status === 403 ? { error: "plan_feature_unavailable" } : undefined).message;
        if (name !== "Save On") expect(message).not.toContain(name);
        expect(message).not.toMatch(/isn't|Couldn't|Finish/);
      }
      for (const kind of ["unconfigured", "space_unsupported", "network"] as const) {
        const message = failureForOutcome({ kind }, name).message;
        if (name !== "Save On") expect(message).not.toContain(name);
      }
    }
  });

  it("keeps a name it does not know, as given", () => {
    setLocale("fr", { persist: false });
    expect(failureForStatus(404, "Les analyses").message).toBe("Pas encore disponible\u00a0: les analyses.");
  });
});
