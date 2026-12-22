import { useLocale } from "@/i18n/store";
import { getMessages, useMessages } from "@/i18n/messages";
import { router, usePathname, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Keyboard, Platform, View } from "react-native";
import { useSession } from "@/features/auth/SessionProvider";
import { useLock } from "@/features/lock/LockProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { TOUR_GAP_MS, usePromptTurn } from "@/features/prompts/prompt-queue";
import { deviceStore } from "@/lib/device-store";
import { GUIDE_REVISION, guideDefinitions, guideStepIndex, nextStepIndex, progressFor, stepMatchesPath } from "./definitions";
import { GuidesContext, type Anchor } from "./context";
import { GuideOverlay } from "./GuideOverlay";
import { canOfferWelcome, emptyGuides, guideStorageKey, readGuides, type GuideId, type GuideState, type Rect } from "./model";

function navigateGuideRoute(route: string, currentPath: string) {
  const destination: Href = route === "/transactions"
    ? { pathname: "/transactions", params: { reset: String(Date.now()), focusSearch: "", category: "", accountId: "", walletName: "", period: "all" } }
    : route === "/more"
      ? { pathname: "/more", params: { guideReset: String(Date.now()) } }
      : route as Href;
  // A native form sheet must leave the stack before another tour page can appear.
  if (["/pay-sheet", "/connect"].includes(currentPath) && route !== currentPath) router.dismissTo(destination);
  else router.navigate(destination);
}
const isNewAccount = (createdAt: string | undefined) => canOfferWelcome(createdAt, Date.now());
type Running = { id: GuideId; index: number };

export function GuidesProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  if (!session) return children;
  return <UserGuidesProvider key={session.user.id} userId={session.user.id} createdAt={session.user.created_at}>{children}</UserGuidesProvider>;
}
/** A page whose title is in the native header has nothing of its own to highlight: the step is about the whole page. */
const WHOLE_PAGE: Rect = { x: 0, y: 0, width: 0, height: 0 };
function UserGuidesProvider({ userId, createdAt, children }: { userId: string; createdAt?: string; children: ReactNode }) {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => { pathRef.current = pathname; }, [pathname]);
  const { activeId } = useActiveSpace();
  const lock = useLock();
  const blocked = lock.locked || lock.obscured;
  const anchors = useRef(new Map<string, Anchor>());
  // Dynamic detail routes live only in this run's memory, never in saved progress.
  const visitedRoutes = useRef(new Map<string, string>());
  const [state, setState] = useState<GuideState>(emptyGuides);
  const stateRef = useRef(state);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState<Running | null>(null);
  const [mode, setMode] = useState<"welcome" | null>(null);
  const [target, setTarget] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const presented = useRef(false);
  const pendingNavigation = useRef<(() => void) | null>(null);
  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const writes = useRef(Promise.resolve());
  const offered = useRef<GuideId | null>(null);
  const runningRef = useRef(running);
  useEffect(() => { runningRef.current = running; }, [running]);
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  const locale = useLocale();
  const words = useMessages().insights.guides;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the words inside follow the locale
  const definitions = useMemo(() => guideDefinitions(Platform.OS === "ios"), [locale]);
  const current = definitions.find(guide => guide.id === running?.id);
  const currentStep = current && running ? current.steps[running.index] : null;

  useEffect(() => {
    let cancelled = false;
    void deviceStore.get(guideStorageKey(userId)).then(raw => {
      if (cancelled) return;
      const value = readGuides(raw);
      stateRef.current = value; setState(value); setReady(true);
    }).catch(() => {
      if (!cancelled) { setReady(true); setNotice(getMessages().insights.guides.provider.loadFailed); }
    });
    return () => { cancelled = true; };
  }, [userId]);
  const update = useCallback((transform: (previous: GuideState) => GuideState) => {
    const next = transform(stateRef.current); stateRef.current = next; setState(next);
    writes.current = writes.current.then(() => deviceStore.set(guideStorageKey(userId), JSON.stringify(next))).catch(() => {
      setNotice(getMessages().insights.guides.provider.saveFailed);
    });
  }, [userId]);
  const register = useCallback((id: string, entry: Anchor) => {
    anchors.current.set(id, entry);
    return () => { if (anchors.current.get(id) === entry) anchors.current.delete(id); };
  }, []);
  const flushNavigation = useCallback(() => {
    presented.current = false;
    const pending = pendingNavigation.current; pendingNavigation.current = null; pending?.();
  }, []);
  const navigate = useCallback((route: string, after?: () => void) => {
    const nativeSheet = ["/pay-sheet", "/connect"].some(path => path === route || path === pathRef.current);
    if (!nativeSheet || route === pathRef.current) {
      navigateGuideRoute(route, pathRef.current); after?.(); return;
    }
    // Hide the guide while the sheet opens or closes. A presented Modal has to go first; on
    // iOS the guide is a window overlay (GuideOverlay), never presented, so it moves at once.
    setTransitioning(true);
    pendingNavigation.current = () => {
      navigateGuideRoute(route, pathRef.current);
      transitionTimer.current = setTimeout(() => { setTransitioning(false); after?.(); }, 450);
    };
    if (!presented.current) flushNavigation();
    else if (Platform.OS !== "ios") transitionTimer.current = setTimeout(flushNavigation, 16);
  }, [flushNavigation]);
  useEffect(() => () => { if (transitionTimer.current) clearTimeout(transitionTimer.current); pendingNavigation.current = null; }, []);
  const pause = useCallback(() => {
    if (transitionTimer.current) clearTimeout(transitionTimer.current);
    pendingNavigation.current = null; presented.current = false; setTransitioning(false);
    setRunning(null); setTarget(null); setMissing(false); setMode(null);
    visitedRoutes.current.clear();
    if (runningRef.current || modeRef.current) setNotice(getMessages().insights.guides.provider.paused);
  }, []);
  const start = useCallback((id: GuideId, replay = false) => {
    if (!ready || blocked) return;
    const definition = definitions.find(guide => guide.id === id)!;
    // Its own page plays it and keeps its place (saveStep). The welcome is left for later.
    if (definition.page) {
      Keyboard.dismiss(); pause(); setNotice(null); offered.current = id;
      navigate(definition.page); return;
    }
    let index = guideStepIndex(definition, stateRef.current.progress[id], replay);
    // Re-select a currently accessible record after resuming away from its detail page.
    if (!definition.steps[index].route && !stepMatchesPath(definition.steps[index], pathRef.current)) {
      while (index > 0 && !definition.steps[index].route) index--;
    }
    Keyboard.dismiss(); setNotice(null); setMode(null); setMissing(false); setTarget(null);
    visitedRoutes.current.clear(); offered.current = id;
    update(previous => ({ ...previous, welcomeSeen: true, progress: { ...previous.progress, [id]: progressFor(definition.steps, index, "paused") } }));
    setRunning({ id, index });
    const route = definition.steps[index].route;
    if (route) navigate(route);
  }, [ready, blocked, definitions, update, navigate, pause]);
  const saveStep = useCallback((id: GuideId, index: number) => {
    const before = stateRef.current.progress[id];
    if (before?.status === "completed" && before.revision === GUIDE_REVISION) return;
    const { steps } = definitions.find(guide => guide.id === id)!;
    if (!steps[index]) return;
    update(previous => ({ ...previous, progress: { ...previous.progress, [id]: progressFor(steps, index, index === steps.length - 1 ? "completed" : "paused") } }));
  }, [definitions, update]);
  const offerWelcome = useCallback(() => {
    if (!ready || blocked) return;
    Keyboard.dismiss(); setRunning(null); setTarget(null); setMode("welcome"); offered.current = "orientation";
    update(previous => ({ ...previous, welcomeSeen: true }));
  }, [ready, blocked, update]);
  // A tour that offers itself waits for its turn: after the first-run pages and any update card,
  // and only once the person has had Home to themselves for a while. Offer future tours the same
  // way (considerWelcome, then the turn), never straight from a screen.
  const [considered, setConsidered] = useState(false);
  const considerWelcome = useCallback(() => {
    if (isNewAccount(createdAt)) setConsidered(true);
  }, [createdAt]);
  const due = considered && ready && !blocked && pathname === "/" && !state.welcomeSeen;
  const open = !!mode || !!running;
  const turn = usePromptTurn("tour", open ? "showing" : due ? "waiting" : "idle", TOUR_GAP_MS);
  useEffect(() => {
    if (!turn || !due || open) return;
    const timer = setTimeout(offerWelcome, 0); return () => clearTimeout(timer);
  }, [turn, due, open, offerWelcome]);
  useEffect(() => {
    const app = AppState.addEventListener("change", value => { if (value !== "active") pause(); });
    const keyboard = Keyboard.addListener("keyboardDidShow", pause);
    return () => { app.remove(); keyboard.remove(); };
  }, [pause]);
  const previousSpace = useRef(activeId);
  useEffect(() => {
    if (previousSpace.current !== activeId) { pause(); previousSpace.current = activeId; }
  }, [activeId, pause]);
  useEffect(() => {
    if (!blocked) return;
    const timer = setTimeout(pause, 0); return () => clearTimeout(timer);
  }, [blocked, pause]);

  useEffect(() => {
    if (!running || !currentStep || blocked) return;
    let alive = true, revealed: Anchor | undefined, measured = false;
    let begun = 0, arrived = 0;
    function measure() {
      if (!alive || !currentStep) return;
      if (!begun) begun = Date.now();
      // Keep the tour alive through route transitions, native sheets and data loading.
      // A failed navigation gets a Continue action instead of ending the walkthrough.
      if (!stepMatchesPath(currentStep, pathRef.current)) {
        if (Date.now() - begun > 8000) setMissing(true);
        return;
      }
      if (!arrived) arrived = Date.now();
      const anchor = anchors.current.get(currentStep.anchor);
      const wholePage = !anchor && currentStep.anchor.startsWith("page-") && Date.now() - arrived > 800;
      if (wholePage) {
        visitedRoutes.current.set(currentStep.id, pathRef.current);
        setMissing(false); setTarget(WHOLE_PAGE); return;
      }
      if (anchor) {
        if (revealed !== anchor) {
          try { anchor.reveal?.(); } catch { /* A list may still be settling. */ }
          revealed = anchor;
        }
        anchor.measure((x, y, width, height) => {
          if (!alive || !Number.isFinite(x + y + width + height) || width <= 0 || height <= 0) return;
          measured = true; setMissing(false);
          visitedRoutes.current.set(currentStep.id, pathRef.current);
          setTarget(old => old && Math.abs(old.x - x) < 1 && Math.abs(old.y - y) < 1 && old.width === width && old.height === height ? old : { x, y, width, height });
        });
      } else { setTarget(null); }
      if (Date.now() - begun > 3000 && (!anchor || !measured)) setMissing(true);
    }
    const first = requestAnimationFrame(measure), timer = setInterval(measure, 160);
    return () => { alive = false; cancelAnimationFrame(first); clearInterval(timer); };
  }, [running, currentStep, blocked]);

  function finish() {
    if (!running || !current) return;
    update(previous => ({ ...previous, progress: { ...previous.progress, [running.id]: progressFor(current.steps, running.index, "completed") } }));
    setRunning(null); setTarget(null); setMissing(false); setMode(null); presented.current = false;
    setNotice(words.provider.complete(current.title));
  }
  function enter(index: number, follow?: () => void) {
    if (!running || !current) return;
    if (index >= current.steps.length) { finish(); return; }
    const step = current.steps[index];
    update(previous => ({ ...previous, progress: { ...previous.progress, [running.id]: progressFor(current.steps, index, "paused") } }));
    setTarget(null); setMissing(false); setRunning({ ...running, index });
    if (step.route) {
      // Re-measure on the same page; don't reset filters or remount a tab per pointer.
      if (step.route !== pathRef.current) navigate(step.route);
    } else if (follow) follow();
    else {
      const visited = visitedRoutes.current.get(step.id);
      if (visited) navigate(visited);
    }
  }
  function next() {
    if (!running || !current || !currentStep) return;
    const anchor = anchors.current.get(currentStep.anchor);
    if ((!anchor && target !== WHOLE_PAGE) || !stepMatchesPath(currentStep, pathname)) { setMissing(true); return; }
    const index = running.index + 1;
    if (index < current.steps.length && !current.steps[index].route && !anchor?.follow) {
      enter(nextStepIndex(current.steps, running.index));
    } else enter(index, currentStep.follow ? anchor?.follow : undefined);
  }
  function skipItem() {
    if (!running || !current) return;
    const index = nextStepIndex(current.steps, running.index);
    if (index >= current.steps.length) { pause(); setNotice(words.provider.later); }
    else enter(index);
  }
  function back() {
    if (!running || !current || running.index === 0) return;
    let index = running.index - 1;
    if (!current.steps[index].route && !visitedRoutes.current.has(current.steps[index].id)) {
      while (index > 0 && !current.steps[index].route) index--;
    }
    enter(index);
  }
  function showGuides() { navigate("/guides", () => { setRunning(null); setMode(null); setTarget(null); }); }
  const claimSuggestion = useCallback((id: GuideId) => {
    if (stateRef.current.progress[id] || stateRef.current.dismissed.includes(id)) return false;
    if (offered.current && offered.current !== id) return false;
    offered.current = id; return true;
  }, []);
  const dismissSuggestion = useCallback((id: GuideId) => update(previous => ({ ...previous, dismissed: [...new Set([...previous.dismissed, id])] })), [update]);
  const visible = !blocked && (!!mode || !!running);
  const overlayVisible = visible && !transitioning;
  // iOS reports positions inside the Pay sheet from the sheet's own top, not the screen's, so a
  // highlight would land on the page behind. There the card sits at the bottom and points at nothing.
  const inIosSheet = Platform.OS === "ios" && currentStep?.route === "/pay-sheet";
  const spot = inIosSheet || target === WHOLE_PAGE ? null : target;
  const lastStep = !!running && !!current && running.index === current.steps.length - 1;
  const action = mode === "welcome" ? words.showEssentials : missing || !target ? words.provider.skipItem : lastStep ? words.provider.done : currentStep?.action ?? words.provider.next;
  const title = mode === "welcome" ? words.provider.startTitle
    : missing ? words.provider.nothingTitle : !target ? words.provider.finding : currentStep?.title ?? "";
  const body = mode === "welcome" ? words.provider.startBody
    : missing ? current?.missing ?? words.provider.skipBody
      : !target ? words.provider.saved : currentStep?.body ?? "";

  return <GuidesContext.Provider value={{ ready, state, definitions, active: !!running || !!mode, notice, isNew: isNewAccount(createdAt), register, start, offerWelcome, considerWelcome, pause, saveStep, claimSuggestion, dismissSuggestion }}>
    <View style={{ flex: 1 }} accessibilityElementsHidden={overlayVisible} importantForAccessibility={overlayVisible ? "no-hide-descendants" : "auto"}>{children}</View>
    {visible ? <GuideOverlay
      visible={overlayVisible} onShow={() => { presented.current = true; }} onDismiss={flushNavigation}
      mode={mode ?? (missing ? "missing" : target ? "coach" : "loading")}
      title={title} body={body} action={action}
      label={mode === "welcome" ? words.provider.welcome : current?.title ?? words.provider.guide}
      step={running?.index ?? 0} total={current?.steps.length ?? 0} target={spot}
      onClose={() => { if (mode) { presented.current = false; setMode(null); } else pause(); }} onBack={back} onGuides={showGuides}
      onNext={() => {
        if (mode === "welcome") start("orientation", true);
        else if (missing || !target) skipItem();
        else next();
      }}
    /> : null}
  </GuidesContext.Provider>;
}
