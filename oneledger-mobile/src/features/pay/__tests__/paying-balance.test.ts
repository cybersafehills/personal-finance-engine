import { balanceAfter, payingBalance } from "../paying-balance";
import type { Wallet, WalletBalance } from "@/features/wallets/types";

const wallet = (balance: Partial<WalletBalance>): Wallet => ({
  id: "a1",
  name: "MTN MoMo",
  provider: "mtn_momo",
  currency: "RWF",
  isPrimary: true,
  latestTxnAt: null,
  balance: { status: "confirmed", amountMinor: 78900n, asOf: "2026-08-20T12:03:00Z", basis: "provider_reported", reasons: [], ...balance },
});

describe("payingBalance", () => {
  it("shows nothing without the paying account's wallet", () => {
    expect(payingBalance(null)).toBeNull();
    expect(payingBalance(undefined)).toBeNull();
  });

  it("a reported balance carries the time it was true", () => {
    const line = payingBalance(wallet({}));
    expect(line?.text).toMatch(/^Balance RWF\s?78,900 · Aug 20, 14:03$/);
    expect(line?.accessibilityLabel).toContain("as of Aug 20, 14:03");
  });

  it("an estimate is said to be one", () => {
    expect(payingBalance(wallet({ status: "estimated" }))?.text).toMatch(/^Balance about RWF\s?78,900 · estimated$/);
  });

  it("an old balance is the last known one", () => {
    const line = payingBalance(wallet({ status: "stale" }));
    expect(line?.text).toMatch(/^Last known balance RWF\s?78,900 · Aug 20, 14:03$/);
    expect(line?.accessibilityLabel).toContain("may no longer be right");
  });

  it("never invents a number", () => {
    expect(payingBalance(wallet({ status: "unavailable", amountMinor: null, asOf: null }))?.text).toBe("Balance: not known yet");
  });
});

describe("balanceAfter", () => {
  it("works out what is left, before fees", () => {
    expect(balanceAfter(wallet({}), 50000)?.text).toMatch(/^Left after sending: RWF\s?28,900 · before fees$/);
  });

  it("says about for an estimated or old balance", () => {
    expect(balanceAfter(wallet({ status: "estimated" }), 900)?.text).toMatch(/^Left after sending: about RWF\s?78,000/);
    expect(balanceAfter(wallet({ status: "stale" }), 900)?.text).toMatch(/about/);
  });

  it("says by how much the amount is over the balance", () => {
    const after = balanceAfter(wallet({}), 80000);
    expect(after?.short).toBe(true);
    expect(after?.text).toMatch(/^RWF\s?1,100 more than your balance$/);
  });

  it("stays quiet without an amount, a known balance, or when hidden", () => {
    expect(balanceAfter(wallet({}), null)).toBeNull();
    expect(balanceAfter(wallet({}), 0)).toBeNull();
    expect(balanceAfter(wallet({ status: "unavailable", amountMinor: null }), 500)).toBeNull();
    expect(balanceAfter(wallet({}), 500, true)).toBeNull();
    expect(balanceAfter(null, 500)).toBeNull();
  });
});
