// Confirmed self-transfers (transfer_links.status = 'linked') move money
// between a user's own accounts: they are never income or spending. The fee
// paid to move it is: that money is gone, so it stays as spending. Budgets
// already honour this (getBudgetActuals); this pure helper gives every other
// summary surface (Home totals, category totals, reports, emails) the same
// rule so figures agree across surfaces. See
// docs/oneledger-3/transfer-exclusion-finding.md. Zero imports (deno-testable).

export type TransferLinkIds = {
  out_transaction_id: string;
  in_transaction_id: string;
};

/** Ids of both legs of every confirmed link. Pass only status='linked' rows. */
export function linkedTransferIdSet(
  links: readonly TransferLinkIds[],
): Set<string> {
  const ids = new Set<string>();
  for (const l of links) {
    ids.add(l.out_transaction_id);
    ids.add(l.in_transaction_id);
  }
  return ids;
}

type SummaryRow = {
  id: string;
  direction?: string;
  // Large columns can arrive as text.
  principal_effect_rwf: number | string | null;
  fee_effect_rwf: number | string | null;
};

/**
 * Rows for an income or spending summary: moves are dropped, and an outgoing
 * one that carried a fee stays as that fee alone. Pass outgoing rows, or rows
 * with their direction; an incoming side never adds anything.
 */
export function excludeLinkedTransfers<T extends SummaryRow>(
  rows: readonly T[],
  linked: ReadonlySet<string>,
): T[] {
  if (linked.size === 0) return [...rows];
  return rows.flatMap((r) => {
    if (!linked.has(r.id)) return [r];
    const feePaid = (r.direction ?? "out") === "out" && Number(r.fee_effect_rwf ?? 0) !== 0;
    return feePaid ? [{ ...r, principal_effect_rwf: 0 }] : [];
  });
}
