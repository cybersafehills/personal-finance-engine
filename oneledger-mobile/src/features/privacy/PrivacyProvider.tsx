import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { deviceStore } from "@/lib/device-store";
import { getMessages } from "@/i18n/messages";

type Preferences = { hidden: boolean; full: boolean };
type PrivacyContextValue = {
  amountsHidden: boolean; fullPrivacy: boolean; saveError: string | null;
  /** The saved choice is still being read, so amounts are masked only for now. */
  loading: boolean;
  toggleAmountsHidden(): void; setFullPrivacy(next: boolean): void;
};
const PrivacyContext = createContext<PrivacyContextValue>({ amountsHidden: false, fullPrivacy: false, saveError: null, loading: false, toggleAmountsHidden: () => {}, setFullPrivacy: () => {} });

export function PrivacyProvider({ children, userId }: { children: ReactNode; userId?: string | null }) {
  // Production supplies an explicit user; mask until their setting loads.
  const [loaded, setLoaded] = useState<{ user: string | null | undefined; prefs: Preferences } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const prefs = useMemo(() => loaded && loaded.user === userId ? loaded.prefs : { hidden: userId !== undefined, full: userId !== undefined }, [loaded, userId]);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    deviceStore.get(`oneledger.privacy.${userId}`).then((raw) => {
      let next: Preferences = { hidden: false, full: false };
      if (raw) { const stored = JSON.parse(raw); next = { hidden: stored.hidden === true, full: stored.full === true }; }
      if (active) { setLoaded({ user: userId, prefs: next }); setSaveError(null); }
    }).catch(() => { if (active) setSaveError(getMessages().account.privacy.loadFailed); });
    return () => { active = false; };
  }, [userId]);
  const save = useCallback((next: Preferences) => {
    setLoaded({ user: userId, prefs: next });
    setSaveError(null);
    if (userId) void deviceStore.set(`oneledger.privacy.${userId}`, JSON.stringify(next)).catch(() => setSaveError(getMessages().account.privacy.saveFailed));
  }, [userId]);
  // The saved choice could not be read, so everything is masked. Asking to see amounts
  // must work on the first tap, not leave full privacy switched on behind it.
  const unreadable = !!saveError && loaded?.user !== userId;
  const loading = !!userId && loaded?.user !== userId && !saveError;
  const toggleAmountsHidden = useCallback(() => save(unreadable ? { hidden: false, full: false } : { ...prefs, hidden: !prefs.hidden }), [prefs, save, unreadable]);
  const setFullPrivacy = useCallback((full: boolean) => save({ ...prefs, full }), [prefs, save]);
  const value = useMemo(() => ({ amountsHidden: prefs.hidden || prefs.full, fullPrivacy: prefs.full, toggleAmountsHidden, setFullPrivacy, saveError, loading }), [prefs, toggleAmountsHidden, setFullPrivacy, saveError, loading]);
  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}
export function usePrivacy(): PrivacyContextValue { return useContext(PrivacyContext); }
