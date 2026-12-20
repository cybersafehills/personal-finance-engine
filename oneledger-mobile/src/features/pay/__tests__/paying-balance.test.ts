import { afterSending, payingBalance } from "../paying-balance";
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

describe("afterSending", () => {
  it("takes the transfer fee off too", () => {
    const after = afterSending(wallet({}), 50000, false, { minor: 250n, saveOn: false });
    expect(after?.main).toMatch(/^RWF\s?28,650 left$/);
    expect(after?.sub).toBe("incl. 250 fee");
  });

  it("takes Save On's fees when its transfers are the plan", () => {
    const after = afterSending(wallet({}), 50000, false, { minor: 1500n, saveOn: true, transfers: 2 });
    expect(after?.main).toMatch(/^RWF\s?27,400 left$/);
    expect(after?.sub).toBe("incl. 1,500 Save On fees");
  });

  it("never takes an unknown fee as zero", () => {
    const after = afterSending(wallet({}), 50000, false, null);
    expect(after?.main).toMatch(/^RWF\s?28,900 left$/);
    expect(after?.sub).toBe("fee not listed");
  });

  it("marks an estimated or old balance as approximate", () => {
    expect(afterSending(wallet({ status: "estimated" }), 900, false, null)?.main).toMatch(/^≈ RWF\s?78,000/);
    expect(afterSending(wallet({ status: "stale" }), 900, false, null)?.main).toMatch(/^≈/);
  });

  it("says how much is missing when the payment and its fee are over the balance", () => {
    const after = afterSending(wallet({}), 78800, false, { minor: 250n, saveOn: false });
    expect(after?.short).toBe(true);
    expect(after?.main).toMatch(/^RWF\s?150 short$/);
  });

  it("shows nothing without an amount, a known balance, or when balances are hidden", () => {
    expect(afterSending(wallet({}), null, false, null)).toBeNull();
    expect(afterSending(wallet({}), 0, false, null)).toBeNull();
    expect(afterSending(wallet({ status: "unavailable", amountMinor: null }), 500, false, null)).toBeNull();
    expect(afterSending(wallet({}), 500, true, null)).toBeNull();
    expect(afterSending(null, 500, false, null)).toBeNull();
  });
});
