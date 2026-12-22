import { computeLocalBalance, describeFreshness, type BalanceTx } from "../balance";

const tx = (over: Partial<BalanceTx>): BalanceTx => ({
  id: Math.random().toString(), occurred_at: "2026-11-17T08:00:00Z", balance_after_rwf: null,
  principal_effect_rwf: 0, fee_effect_rwf: 0, settlement_state: "settled", sync_state: "synced", ...over,
});

describe("computeLocalBalance", () => {
  it("separates the provider-confirmed figure from the local estimate", () => {
    const b = computeLocalBalance([
      tx({ id: "a", occurred_at: "2026-11-16T10:00:00Z", balance_after_rwf: 50_000 }),
      tx({ id: "b", sync_state: "pending", principal_effect_rwf: -4200, fee_effect_rwf: -100 }),
    ]);
    expect(b).toMatchObject({ confirmedRwf: 50_000, pendingEffectRwf: -4300, estimatedRwf: 45_700, includesUnsynced: true, pendingCount: 1 });
  });
  it("takes the NEWEST synced balance, not the first row", () => {
    const b = computeLocalBalance([
      tx({ id: "old", occurred_at: "2026-11-01T00:00:00Z", balance_after_rwf: 1 }),
      tx({ id: "new", occurred_at: "2026-11-10T00:00:00Z", balance_after_rwf: 2 }),
    ]);
    expect(b.confirmedRwf).toBe(2);
  });
  it("counts a row once even if it appears twice, and ignores merged duplicates", () => {
    const row = tx({ id: "p", sync_state: "pending", principal_effect_rwf: -100 });
    const b = computeLocalBalance([tx({ balance_after_rwf: 1000 }), row, row, tx({ id: "m", sync_state: "pending", principal_effect_rwf: -999, dedupe_state: "merged" })]);
    expect(b.pendingEffectRwf).toBe(-100);
  });
  it("excludes refused entries from the estimate", () => {
    const b = computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ sync_state: "failed", principal_effect_rwf: -500 })]);
    expect(b.estimatedRwf).toBe(1000);
  });
  it("gives no estimate (not a made-up zero) without a confirmed balance", () => {
    expect(computeLocalBalance([tx({ sync_state: "pending", principal_effect_rwf: -5 })]).estimatedRwf).toBeNull();
  });
});

describe("describeFreshness", () => {
  const now = Date.parse("2026-11-17T12:00:00Z");
  it("never synced", () => expect(describeFreshness({ lastSyncedAtIso: null, unsyncedCount: 0, nowMs: now }).caveat).toBe("never_synced"));
  it("includes unsynced", () => expect(describeFreshness({ lastSyncedAtIso: "2026-11-17T11:59:00Z", unsyncedCount: 2, nowMs: now }).label).toMatch(/2 changes/));
  it("stale", () => expect(describeFreshness({ lastSyncedAtIso: "2026-11-10T00:00:00Z", unsyncedCount: 0, nowMs: now }).caveat).toBe("may_be_stale"));
  it("fresh", () => expect(describeFreshness({ lastSyncedAtIso: "2026-11-17T11:00:00Z", unsyncedCount: 0, nowMs: now }).caveat).toBe("none"));
});

it("does not use failed, pending, invalid or unknown-sync observations as confirmed", () => {
  for (const over of [
    { settlement_state: "failed" }, { settlement_state: "pending" },
    { sync_state: "unknown" }, { occurred_at: "invalid" },
    { balance_after_rwf: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    expect(computeLocalBalance([tx({ balance_after_rwf: 1000, ...over })]).confirmedRwf).toBeNull();
  }
});
it("invalid and future sync times cannot be up to date", () => {
  for (const lastSyncedAtIso of ["invalid", "2099-01-01T00:00:00Z"]) {
    expect(describeFreshness({ lastSyncedAtIso, unsyncedCount: 0, nowMs: Date.now() }).caveat).toBe("may_be_stale");
  }
});
it("includes synced activity after a balance message, once, with fees", () => {
  const payment = tx({ id: "later", occurred_at: "2026-11-17T09:00:00Z", principal_effect_rwf: -100, fee_effect_rwf: -10 });
  const b = computeLocalBalance([tx({ balance_after_rwf: 1000 }), payment, payment]);
  expect(b.confirmedRwf).toBe(1000);
  expect(b.estimatedRwf).toBe(890);
  expect(b.includesUnsynced).toBe(false);
});
it("withholds an estimate when later activity has unresolved effects", () => {
  expect(computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ occurred_at: "2026-11-17T09:00:00Z", settlement_state: "pending" })]).estimatedRwf).toBeNull();
});
it("never rounds a derived balance outside the safe integer range", () => {
  const b = computeLocalBalance([
    tx({ balance_after_rwf: Number.MAX_SAFE_INTEGER }),
    tx({ occurred_at: "2026-11-17T09:00:00Z", principal_effect_rwf: 2 }),
  ]);
  expect(b.estimatedRwf).toBeNull();
});
it("null pending accounting effects do not produce a guessed estimate", () => {
  expect(computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ sync_state: "pending", principal_effect_rwf: null })]).estimatedRwf).toBeNull();
});
it("does not confirm a future observation or estimate from future activity", () => {
  const now = Date.parse("2026-11-17T08:30:00Z");
  expect(computeLocalBalance([tx({ occurred_at: "2026-11-17T09:00:00Z", balance_after_rwf: 1000 })], now).confirmedRwf).toBeNull();
  expect(computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ occurred_at: "2026-11-17T09:00:00Z", principal_effect_rwf: -100 })], now).estimatedRwf).toBeNull();
});

it("does not let array ordering choose between conflicting simultaneous balance observations", () => {
  const a = tx({ id: "a", balance_after_rwf: 1000 });
  const b = tx({ id: "b", balance_after_rwf: 900 });
  for (const rows of [[a, b], [b, a]]) {
    expect(computeLocalBalance(rows)).toMatchObject({ confirmedRwf: null, estimatedRwf: null });
  }
});
it("withholds estimates when a simultaneous effect has no provable order relative to the balance", () => {
  const a = tx({ id: "observation", balance_after_rwf: 1000 });
  const b = tx({ id: "payment", principal_effect_rwf: -100, fee_effect_rwf: -10 });
  for (const rows of [[a, b], [b, a]]) {
    expect(computeLocalBalance(rows)).toMatchObject({ confirmedRwf: 1000, estimatedRwf: null });
  }
});
it("ignores failed simultaneous effects rather than making a valid balance ambiguous", () => {
  expect(computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ settlement_state: "failed", principal_effect_rwf: -100 })]).estimatedRwf).toBe(1000);
});

it("withholds estimates for unsynced activity with invalid or future timestamps", () => {
  const now = Date.parse("2026-11-17T08:30:00Z");
  for (const occurred_at of ["invalid", "2026-11-17T09:00:00Z"]) {
    expect(computeLocalBalance([tx({ balance_after_rwf: 1000 }), tx({ sync_state: "pending", occurred_at, principal_effect_rwf: -100 })], now).estimatedRwf).toBeNull();
  }
});

describe("OL-IOS-030: a category edit on a record the server already has", () => {
  const seen = "2026-11-17T08:01:00Z";
  it("does not count its money a second time", () => {
    const b = computeLocalBalance([
      tx({ id: "obs", balance_after_rwf: 1000 }),
      tx({ id: "old", occurred_at: "2026-11-16T08:00:00Z", principal_effect_rwf: -300, sync_state: "pending", server_updated_at: seen }),
      tx({ id: "new", occurred_at: "2026-11-17T09:00:00Z", principal_effect_rwf: -100, sync_state: "pending", server_updated_at: seen }),
    ]);
    expect(b).toMatchObject({ confirmedRwf: 1000, pendingEffectRwf: 0, pendingCount: 0, estimatedRwf: 900 });
  });
  it("keeps its balance message as the confirmed figure", () => {
    expect(computeLocalBalance([tx({ balance_after_rwf: 1000, sync_state: "pending", server_updated_at: seen })]).confirmedRwf).toBe(1000);
  });
});
