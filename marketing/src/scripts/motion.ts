import { animate } from "motion/mini";
import { hover, inView, press, spring, type AnimationPlaybackControlsWithThen } from "motion";

// Motion's DOM API keeps the static Astro pages and native navigation intact.
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const curve: [number, number, number, number] = [0.22, 1, 0.36, 1];
const effects = new Map<AnimationPlaybackControlsWithThen, Element>();
const containers = new Map<Element, () => void>();
const stop = (effect?: AnimationPlaybackControlsWithThen) => {
  if (!effect) return;
  const el = effects.get(effect);
  // Native animation commitStyles cannot commit to hidden/detached targets.
  if (el?.isConnected && el.getClientRects().length) effect.stop();
  else effect.cancel();
  effects.delete(effect);
};
const track = (effect: AnimationPlaybackControlsWithThen, el: Element) => {
  effects.set(effect, el);
  if (!el.isConnected || !el.getClientRects().length) {
    effect.cancel(); effects.delete(effect);
    queueMicrotask(() => containers.get(el)?.());
    return effect;
  }
  void effect.then(() => effects.delete(effect));
  return effect;
};
const cancelHidden = () => effects.forEach((el, effect) => {
  if (!el.isConnected || !el.getClientRects().length) {
    effect.cancel(); effects.delete(effect); containers.get(el)?.();
    const state = states.get(el as HTMLElement);
    if (state) { state.hovered = state.pressed = state.focused = false; (el as HTMLElement).style.removeProperty("transform"); }
  }
});
const cleanups: (() => void)[] = [];
const finishers = new Set<() => void>();
const abort = new AbortController();

const buttonSelector = ".btn, .filter-button, .ibtn, .demo-controls button, .tour-controls button, #menu-btn";
const targets = document.querySelectorAll<HTMLElement>(`${buttonSelector}, .resource-card, .story-card, .use-case-card, .pricing-card`);
const states = new Map<HTMLElement, { hovered: boolean; pressed: boolean; focused: boolean; effect?: AnimationPlaybackControlsWithThen }>();
targets.forEach(el => states.set(el, { hovered: false, pressed: false, focused: false }));
function feedback(el: HTMLElement) {
  const state = states.get(el);
  if (!state) return;
  stop(state.effect);
  if (reduced.matches) { el.style.removeProperty("transform"); return; }
  const card = el.matches(".resource-card, .story-card, .use-case-card, .pricing-card");
  state.effect = track(animate(el, {
    transform: `translateY(${state.pressed ? 0 : state.hovered || state.focused ? card ? -4 : -2 : 0}px) scale(${state.pressed ? 0.975 : 1})`,
  }, { type: spring, stiffness: 480, damping: 34, mass: 0.6 }), el);
}
cleanups.push(hover(targets, el => {
  if (!(el instanceof HTMLElement)) return;
  states.get(el)!.hovered = true; feedback(el);
  return () => { states.get(el)!.hovered = false; feedback(el); };
}));
cleanups.push(press(buttonSelector, el => {
  if (!(el instanceof HTMLElement) || !states.has(el)) return;
  states.get(el)!.pressed = true; feedback(el);
  return () => { states.get(el)!.pressed = false; feedback(el); };
}));
targets.forEach(el => {
  el.addEventListener("focusin", () => { if (el.matches(":focus-visible")) { states.get(el)!.focused = true; feedback(el); } }, { signal: abort.signal });
  el.addEventListener("focusout", () => { states.get(el)!.focused = false; feedback(el); }, { signal: abort.signal });
});

// Page/section entrances never leave content hidden while scripts load.
if (!reduced.matches) {
  document.querySelectorAll<HTMLElement>(".hero h1, .hero-copy, .page-intro h1, .page-intro .page-lead, .app-hero h1, .app-hero .page-lead").forEach((el, i) => {
    track(animate(el, { transform: ["translateY(12px)", "translateY(0px)"], opacity: el.matches("h1") ? [0.8, 1] : [1, 1] }, { duration: 0.38, delay: Math.min(i, 2) * 0.045, ease: curve }), el);
  });
  cleanups.push(inView("main h2", el => {
    if (!reduced.matches) track(animate(el, { transform: ["translateY(10px)", "translateY(0px)"], opacity: [0.8, 1] }, { duration: 0.34, ease: curve }), el);
  }, { amount: 0.3 }));
}

// Animate the native disclosures, including interrupted open/close gestures.
const groups = new Map<string, (() => void)[]>();
document.querySelectorAll<HTMLDetailsElement>("main details").forEach(details => {
  const summary = details.querySelector("summary");
  if (!summary) return;
  const name = details.getAttribute("name");
  if (name) details.removeAttribute("name"); // JS preserves exclusivity while siblings close smoothly.
  let wanted = details.open;
  let effect: AnimationPlaybackControlsWithThen | undefined;
  let generation = 0;
  const settle = () => {
    generation++; stop(effect); effect = undefined;
    details.open = wanted;
    details.style.removeProperty("height"); details.style.removeProperty("overflow");
  };
  finishers.add(settle); containers.set(details, settle);
  details.addEventListener("toggle", () => { if (!effect) wanted = details.open; }, { signal: abort.signal });
  function setOpen(next: boolean) {
    wanted = next;
    const token = ++generation;
    stop(effect);
    const start = details.getBoundingClientRect().height;
    details.style.removeProperty("height");
    details.open = true;
    const end = next ? details.getBoundingClientRect().height : summary!.getBoundingClientRect().height +
      parseFloat(getComputedStyle(details).paddingTop || "0") + parseFloat(getComputedStyle(details).paddingBottom || "0") +
      parseFloat(getComputedStyle(details).borderTopWidth || "0") + parseFloat(getComputedStyle(details).borderBottomWidth || "0");
    if (reduced.matches) { settle(); return; }
    details.style.overflow = "hidden";
    effect = track(animate(details, { height: [start, end] }, { duration: 0.24, ease: curve }), details);
    void effect.then(() => { if (token === generation) settle(); });
  }
  if (name) {
    const siblings = groups.get(name) || [];
    siblings.push(() => { if (wanted) setOpen(false); }); groups.set(name, siblings);
  }
  summary.addEventListener("click", event => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const next = !wanted;
    if (next && name) groups.get(name)?.forEach(close => close());
    setOpen(next);
  }, { signal: abort.signal });
});

// Mobile menu: aria state changes immediately; inert prevents focus during exit.
const menuButton = document.getElementById("menu-btn") as HTMLButtonElement | null;
const menu = document.getElementById("mobile-nav");
if (menuButton && menu) {
  let wanted = false;
  let effect: AnimationPlaybackControlsWithThen | undefined;
  let generation = 0;
  const settle = () => {
    generation++; stop(effect); effect = undefined;
    menu.hidden = !wanted; menu.inert = !wanted;
    menu.style.removeProperty("height"); menu.style.removeProperty("overflow"); menu.style.removeProperty("opacity");
  };
  finishers.add(settle); containers.set(menu, settle);
  const setMenu = (open: boolean) => {
    wanted = open;
    const token = ++generation;
    stop(effect);
    const start = menu.hidden ? 0 : menu.getBoundingClientRect().height;
    menu.hidden = false; menu.inert = !open;
    menu.style.removeProperty("height");
    const end = open ? menu.getBoundingClientRect().height : 0;
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    if (reduced.matches) { settle(); return; }
    menu.style.overflow = "hidden";
    effect = track(animate(menu, { height: [start, end], opacity: open ? [0.5, 1] : [1, 0] }, { duration: 0.22, ease: curve }), menu);
    void effect.then(() => { if (token === generation) settle(); });
  };
  menuButton.addEventListener("click", () => setMenu(!wanted), { signal: abort.signal });
  menu.querySelectorAll("a").forEach(link => link.addEventListener("click", () => setMenu(false), { signal: abort.signal }));
  document.addEventListener("keydown", event => { if (event.key === "Escape" && wanted) { setMenu(false); menuButton.focus(); } }, { signal: abort.signal });
  const desktop = window.matchMedia("(min-width: 1024px)");
  const resize = () => { if (desktop.matches) setMenu(false); };
  desktop.addEventListener("change", resize); cleanups.push(() => desktop.removeEventListener("change", resize));
}

// Observe existing controls instead of replacing feature, demo or billing logic.
const changes = new MutationObserver(records => {
  cancelHidden();
  if (reduced.matches) return;
  records.forEach(record => {
    const el = record.target;
    if (!(el instanceof HTMLElement)) return;
    if (record.attributeName === "aria-pressed" && el.getAttribute("aria-pressed") === "true" && states.has(el)) {
      const state = states.get(el)!; stop(state.effect);
      const lift = state.hovered || state.focused ? -2 : 0;
      state.effect = track(animate(el, { transform: [`translateY(${lift}px) scale(0.975)`, `translateY(${lift}px) scale(1)`] }, { duration: 0.2, ease: curve }), el);
    }
    if (record.attributeName === "hidden" && !el.hidden && el.matches("[data-panel], [data-tour-panel]")) {
      track(animate(el, { transform: ["translateY(6px)", "translateY(0px)"], opacity: [1, 1] }, { duration: 0.22, ease: curve }), el);
    }
  });
});
changes.observe(document.querySelector("main")!, { subtree: true, attributes: true, attributeFilter: ["aria-pressed", "hidden"] });

function resetMotion() {
  effects.forEach((_el, effect) => stop(effect)); effects.clear();
  finishers.forEach(finish => finish());
  states.forEach((state, el) => { state.hovered = state.pressed = state.focused = false; el.style.removeProperty("transform"); });
  document.querySelectorAll<HTMLElement>("main h1, main h2, .hero-copy, .page-lead, [data-panel], [data-tour-panel]").forEach(el => {
    el.style.removeProperty("opacity"); el.style.removeProperty("transform");
  });
}
window.addEventListener("resize", cancelHidden, { signal: abort.signal });
reduced.addEventListener("change", resetMotion);
document.addEventListener("visibilitychange", () => { if (document.hidden) resetMotion(); }, { signal: abort.signal });
window.addEventListener("pagehide", event => {
  resetMotion();
  if (event.persisted) return; // Keep handlers for native back/forward-cache restoration.
  abort.abort(); changes.disconnect(); cleanups.forEach(cleanup => cleanup());
  reduced.removeEventListener("change", resetMotion);
}, { once: true });
