import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { readDraft, removeDraft, writeDraft, type PaymentDraft } from "./draft";

export function usePaymentDraft(user: string | null, space: string | null, explicit: boolean, draft: PaymentDraft, apply: (draft: PaymentDraft) => void) {
  const scope = user && space ? `${user}:${space}` : null;
  const latest = useRef({ draft, apply });
  useLayoutEffect(() => { latest.current = { draft, apply }; });
  const [loaded, setLoaded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const suppressed = useRef(false);
  const previousScope = useRef(scope);
  useEffect(() => {
    if (!user || !space) return;
    let active = true;
    suppressed.current = false;
    const changedScope = previousScope.current !== null && previousScope.current !== scope;
    previousScope.current = scope;
    const initial = JSON.stringify(latest.current.draft);
    void (async () => {
      try {
        const saved = explicit ? null : await readDraft(user, space);
        if (!active) return;
        if (saved && initial === JSON.stringify(latest.current.draft)) {
          latest.current.apply(saved);
          setNotice("Unfinished payment restored. Check the details and your provider's messages before continuing.");
        } else if (changedScope && initial === JSON.stringify(latest.current.draft)) {
          latest.current.apply({ receiver: "", name: "", amount: "", accountId: null, choice: null, request: null });
          setNotice(null);
        }
      } catch {
        if (active) setNotice("Draft recovery isn't available. Keep this screen open while preparing your payment.");
      } finally { if (active) setLoaded(scope); }
    })();
    return () => { active = false; };
  }, [user, space, scope, explicit]);

  const persist = useCallback(async (request?: PaymentDraft["request"]) => {
    if (!user || !space || loaded !== scope || suppressed.current) return;
    try {
      const value = { ...latest.current.draft, ...(request !== undefined ? { request } : {}) };
      latest.current.draft = value;
      await writeDraft(user, space, value);
    }
    catch { setNotice("This draft couldn't be saved on your phone. Keep this screen open."); }
  }, [user, space, loaded, scope]);
  useEffect(() => {
    const timer = setTimeout(() => { void persist(); }, 400);
    return () => clearTimeout(timer);
  }, [draft, persist]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { if (state !== "active") void persist(); });
    return () => subscription.remove();
  }, [persist]);

  const clear = useCallback(async () => {
    suppressed.current = true;
    setNotice(null);
    if (user && space) await removeDraft(user, space).catch(() => {
      setNotice("The saved draft couldn't be cleared. Check existing payments before starting again.");
    });
  }, [user, space]);
  const resumeSaving = () => { suppressed.current = false; void persist(); };
  return { notice, clear, persist, resumeSaving };
}
