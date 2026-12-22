import { useEffect, useMemo, useState } from "react";

import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

import { loadPlan } from "./queries";

/**
 * Whether any Space this person owns has a paid plan, whichever Space is open. Asked only while
 * nothing can be bought (`ask`), to keep Plan & billing for someone with a plan to manage or
 * restore. False until the server says so.
 */
export function useHasPaidPlan(ask: boolean): boolean {
  const { spaces } = useActiveSpace();
  const owned = useMemo(() => spaces.filter((s) => s.role === "owner").map((s) => s.id).join(","), [spaces]);
  const [paidFor, setPaidFor] = useState<string | null>(null);
  useEffect(() => {
    if (!ask || !owned) return;
    let cancelled = false;
    void Promise.all(owned.split(",").map((id) => loadPlan(id).then((p) => p.storedPlan !== "free", () => false)))
      .then((paid) => { if (!cancelled) setPaidFor(paid.some(Boolean) ? owned : null); });
    return () => { cancelled = true; };
  }, [ask, owned]);
  return paidFor !== null && paidFor === owned;
}
