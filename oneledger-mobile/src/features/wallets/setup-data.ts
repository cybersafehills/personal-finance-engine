import { useCallback } from "react";

import { fetchWallets } from "@/api/mobile-api";
import { loadGrowthProfile } from "@/features/growth/profile";
import { loadPlan } from "@/features/plan/queries";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";

import type { Wallet } from "./types";

/** The kinds of wallet a new person can add in one go, in the order they are offered. */
export const SETUP_KINDS = ["mtn_momo", "airtel_money", "bank", "cash"] as const;
export type SetupKind = (typeof SETUP_KINDS)[number];
const isKind = (value: string): value is SetupKind => (SETUP_KINDS as readonly string[]).includes(value);

/** How many wallets the Free plan keeps. The database decides; this only lets us say so before saving. */
export const FREE_WALLETS = 1;

/** Cash is stored as "other", so either counts as having it. */
const covers = (wallet: Wallet, kind: SetupKind) => wallet.provider === kind || (kind === "cash" && wallet.provider === "other");

/** The wallets this person said they use that are not here yet. */
export const missingKinds = (said: readonly string[], wallets: readonly Wallet[]): SetupKind[] =>
  said.filter(isKind).filter((kind) => !wallets.some((wallet) => covers(wallet, kind)));

/**
 * The Space's wallets, what the person said they use during sign-up, and whether the Space is on
 * Free. The last two only shape suggestions, so a failed read leaves them out instead of failing.
 */
export function useWalletSetupData() {
  const { activeId } = useActiveSpace();
  // No cached list: an old "no wallets" answer would offer to add a second one.
  const wallets = useQuery(useCallback(() => fetchWallets(), []));
  const extras = useQuery(useCallback(async () => {
    const [said, free] = await Promise.all([
      loadGrowthProfile().then((profile) => profile?.answers.providers ?? [], () => []),
      activeId ? loadPlan(activeId).then((plan) => plan.plan === "free", () => false) : false,
    ]);
    return { said, free };
  }, [activeId]));
  const list = wallets.data?.ok ? wallets.data.wallets : null;
  const failed = !!wallets.error || (!!wallets.data && !wallets.data.ok);
  return {
    list,
    failed,
    message: wallets.error ?? (wallets.data && !wallets.data.ok ? wallets.data.message : null),
    refresh: wallets.refresh,
    /** null until read, so nothing is preselected and then changes under the person's finger. */
    extras: extras.data ?? (extras.error ? { said: [] as string[], free: false } : null),
  };
}
