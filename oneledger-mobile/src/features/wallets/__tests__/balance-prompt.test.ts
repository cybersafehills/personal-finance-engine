import { balanceCheckCode, balancePrompt, pickBalanceTarget } from "../balance-prompt";
import type { BalanceStatus, Wallet } from "../types";

const wallet = (id: string, status: BalanceStatus, over: Partial<Wallet> = {}): Wallet => ({
  id,
  name: id,
  provider: "mtn_momo",
  currency: "RWF",
  isPrimary: false,
  latestTxnAt: null,
  balance: {
    status,
    amountMinor: status === "unavailable" ? null : 1000n,
    asOf: status === "unavailable" ? null : "2026-12-01T08:00:00Z",
    basis: status === "unavailable" ? null : "manual",
    reasons: [],
  },
  ...over,
});

describe("balancePrompt", () => {
  it("asks for a balance when there is no wallet or no balance", () => {
    expect(balancePrompt(null)?.kind).toBe("add");
    expect(balancePrompt(undefined)?.label).toBe("Add your balance");
    expect(balancePrompt(wallet("a", "unavailable"))?.kind).toBe("add");
  });

  it("offers an update when the balance is out of date", () => {
    expect(balancePrompt(wallet("a", "stale"))).toEqual({ kind: "update", label: "Update your balance" });
  });

  it("stays quiet when the balance is current", () => {
    expect(balancePrompt(wallet("a", "confirmed"))).toBeNull();
    expect(balancePrompt(wallet("a", "estimated"))).toBeNull();
  });
});

describe("pickBalanceTarget", () => {
  it("uses the named wallet, and nothing when it isn't there", () => {
    const ws = [wallet("a", "confirmed"), wallet("b", "unavailable")];
    expect(pickBalanceTarget(ws, "a")?.id).toBe("a");
    expect(pickBalanceTarget(ws, "gone")).toBeNull();
  });

  it("prefers the main wallet without a balance, then any without one", () => {
    expect(pickBalanceTarget([wallet("a", "unavailable"), wallet("b", "unavailable", { isPrimary: true })])?.id).toBe("b");
    expect(pickBalanceTarget([wallet("a", "confirmed", { isPrimary: true }), wallet("b", "stale")])?.id).toBe("b");
  });

  it("falls back to the main wallet, then the first, then none", () => {
    expect(pickBalanceTarget([wallet("a", "confirmed"), wallet("b", "estimated", { isPrimary: true })])?.id).toBe("b");
    expect(pickBalanceTarget([wallet("a", "confirmed"), wallet("b", "estimated")])?.id).toBe("a");
    expect(pickBalanceTarget([])).toBeNull();
  });
});

describe("balanceCheckCode", () => {
  it("knows MTN MoMo's balance code and offers none it isn't sure of", () => {
    expect(balanceCheckCode("mtn_momo")).toBe("*182*6*1#");
    expect(balanceCheckCode("airtel_money")).toBeNull();
    expect(balanceCheckCode(null)).toBeNull();
  });
});
