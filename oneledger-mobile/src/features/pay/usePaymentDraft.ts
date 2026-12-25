import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { readDraft, takeDraft, removeDraft, writeDraft, type PaymentDraft } from "./draft";
import { getMessages } from "@/i18n/messages";

/**
 * A fresh draft is saved; a recovered draft gets one return visit before it expires.
 *
 * Leaving the app follows the same rule whether or not the phone closed it meanwhile: the
 * receiver is still there the first time the person comes back, and leaving again without
 * paying empties the form (`leave.expire`). Another receiver is a new payment with its own visit.
 * `leave.busy` says a hand-off is under way, which is not walking away.
 */
export function usePaymentDraft(user: string | null, space: string | null, explicit: boolean, draft: PaymentDraft, apply: (draft: PaymentDraft) => void, leave?: { busy: () => boolean; expire: () => void }) {
  const scope = user && space ? `${user}:${space}` : null;
  const latest = useRef({ draft, apply, scope, leave });
  const [loaded, setLoaded] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const session = useRef({ scope, ready: false, cancelRestore: false, value: draft, mode: "loading" as "loading" | "saving" | "restored" | "cleared" });
  useLayoutEffect(() => {
    latest.current = { draft, apply, scope, leave };
    if (session.current.scope === scope) session.current.value = draft;
  });
  // The receiver already on its return visit, and whether the app was really left (not just covered).
  const returned = useRef<string | null>(null);
  const away = useRef(false);
  const previousScope = useRef(scope);
  useEffect(() => {
    if (!user || !space) return;
    let active = true;
    const visit = { scope, ready: false, cancelRestore: false, value: latest.current.draft, mode: "loading" as "loading" | "saving" | "restored" | "cleared" };
    session.current = visit;
    const stillOpen = () => active && session.current === visit && !visit.cancelRestore && visit.mode !== "cleared";
    const changedScope = previousScope.current !== null && previousScope.current !== scope;
    previousScope.current = scope;
    const initial = JSON.stringify(latest.current.draft);
    void (async () => {
      try {
        const saved = explicit ? null : await readDraft(user, space);
        if (!stillOpen()) return;
        if (saved && initial === JSON.stringify(latest.current.draft)) {
          // The queued take is atomic, but only begins after the screen is
          // still active (including React's development effect replay).
          const recovered = await takeDraft(user, space);
          if (!stillOpen()) return;
          if (recovered && initial === JSON.stringify(latest.current.draft)) {
            visit.mode = "restored";
            returned.current = recovered.receiver;
            latest.current.apply(recovered);
            setRestored(true);
          } else {
            visit.mode = "saving";
            setRestored(false);
          }
          setNotice(null);
        } else {
          visit.mode = "saving";
          setRestored(false);
          if (changedScope && initial === JSON.stringify(latest.current.draft)) {
            latest.current.apply({ receiver: "", name: "", amount: "", accountId: null, choice: null, request: null });
          }
          setNotice(null);
        }
      } catch {
        if (active) { visit.mode = "saving"; setNotice(getMessages().pay.draft.unavailable); }
      } finally {
        visit.ready = true;
        if (active) setLoaded(scope);
      }
    })();
    return () => {
      active = false;
      if (!visit.ready) return;
      if (visit.mode === "restored") void removeDraft(user, space).catch(() => undefined);
      // Flush even a quick back tap before the debounce. Scope changes must not
      // write the next Space's form into the previous Space.
      else if (visit.mode === "saving" && session.current === visit) {
        void writeDraft(user, space, visit.value).catch(() => undefined);
      }
    };
  }, [user, space, scope, explicit]);

  const persist = useCallback(async (request?: PaymentDraft["request"]) => {
    const visit = session.current;
    if (!user || !space || !visit.ready || visit.scope !== scope || visit.mode === "cleared" || visit.mode === "loading") return;
    if (visit.mode === "restored" && request === undefined) return;
    try {
      const value = { ...latest.current.draft, ...(request !== undefined ? { request } : {}) };
      latest.current.draft = value;
      visit.value = value;
      await writeDraft(user, space, value);
    } catch { setNotice(getMessages().pay.draft.saveFailed); }
  }, [user, space, scope]);
  useEffect(() => {
    if (loaded !== scope) return;
    const timer = setTimeout(() => { void persist(); }, 400);
    return () => clearTimeout(timer);
  }, [draft, persist, loaded, scope]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      const visit = session.current;
      const { leave: rule } = latest.current;
      const receiver = latest.current.draft.receiver.trim();
      if (state === "background" && rule && receiver && !rule.busy() && visit.mode !== "cleared" && visit.mode !== "loading") {
        if (visit.mode === "restored" && returned.current?.trim() === receiver) {
          returned.current = null;
          if (user && space) void removeDraft(user, space).catch(() => undefined);
          rule.expire();
          return;
        }
        // Not seen again yet: kept, in case the phone closes the app before the return.
        visit.mode = "saving";
        away.current = true;
      }
      if (state === "active" && away.current) {
        away.current = false;
        if (visit.mode === "saving" && receiver) {
          visit.mode = "restored";
          returned.current = latest.current.draft.receiver;
          if (user && space) void removeDraft(user, space).catch(() => undefined);
        }
        return;
      }
      if (state !== "active") void persist();
    });
    return () => subscription.remove();
  }, [persist, user, space]);

  const clear = useCallback(async () => {
    session.current.cancelRestore = true;
    session.current.mode = "cleared";
    setRestored(false);
    setNotice(null);
    if (user && space) await removeDraft(user, space).catch(() => setNotice(getMessages().pay.draft.clearFailed));
  }, [user, space]);
  const resumeSaving = () => { session.current.mode = "saving"; };
  return { notice, restored: loaded === scope && restored, clear, persist, resumeSaving };
}
