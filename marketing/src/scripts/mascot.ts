import { animate } from "motion/mini";
import { hover, type AnimationPlaybackControlsWithThen } from "motion";

type Pose = "welcome" | "guide" | "spending-review" | "seated" | "thinking";
type Reaction = "default" | "encourage" | "curious";
const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
const storageKey = "oneledger:mascot-motion-paused";
let paused = false;
try { paused = localStorage.getItem(storageKey) === "true"; } catch { /* Private storage may be unavailable. */ }
const controllers: { sync: () => void; visibility: () => void; dispose: () => void }[] = [];
const curve: [number, number, number, number] = [.45, 0, .55, 1];

document.querySelectorAll<HTMLElement>("[data-fold-pose]").forEach(root => {
  const pose = root.dataset.foldPose as Pose;
  const button = root.querySelector<HTMLButtonElement>("[data-fold-character]")!;
  const toggle = root.querySelector<HTMLButtonElement>("[data-fold-motion-toggle]")!;
  const figure = root.querySelector<HTMLElement>("[data-fold-body]")!;
  const part = root.querySelector<SVGGElement>("[data-fold-part]");
  const image = root.querySelector<HTMLImageElement>(".fold-still")!;
  const abort = new AbortController();
  let visible = false, ready = false, playing = false;
  let queued: Reaction | undefined;
  let generation = 0, lastStarted = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reactionTimer: ReturnType<typeof setTimeout> | undefined;
  let effects: AnimationPlaybackControlsWithThen[] = [];
  const interval = pose === "seated" ? 14000 : pose === "guide" ? 11000 : 8500;
  const eligible = () => ready && visible && !paused && !preference.matches && !document.hidden && button.getClientRects().length > 0;
  const cancel = () => {
    generation++; clearTimeout(timer); clearTimeout(reactionTimer); effects.forEach(effect => effect.cancel()); effects = [];
    figure.style.removeProperty("transform"); part?.style.removeProperty("transform");
    playing = false; queued = undefined; root.dataset.foldState = "rest";
  };
  const schedule = () => {
    clearTimeout(timer);
    if (eligible()) timer = setTimeout(() => play("default", false), interval);
  };
  function play(reaction: Reaction = "default", explicit = false) {
    if (!eligible()) return;
    if (playing && (!explicit || performance.now() - lastStarted < 900)) {
      if (reaction !== "default") queued = reaction;
      return;
    }
    cancel(); playing = true; lastStarted = performance.now();
    const token = generation;
    root.dataset.foldState = "gesturing";
    root.dataset.foldReaction = reaction;
    let frames: string[], duration: number;
    if (reaction === "curious") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-2px) rotate(-6deg)", "translateY(0px) rotate(4deg)", "translateY(0px) rotate(0deg)"]; duration = 2.6;
    } else if (reaction === "encourage") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-7px) rotate(-3deg)", "translateY(0px) rotate(3deg)", "translateY(-3px) rotate(0deg)", "translateY(0px) rotate(0deg)"]; duration = 2;
    } else if (pose === "welcome") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-8px) rotate(-3deg)", "translateY(0px) rotate(2deg)", "translateY(-4px) rotate(-1deg)", "translateY(0px) rotate(0deg)"]; duration = 2.6;
    } else if (pose === "guide") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-4px) rotate(-3deg)", "translateY(-2px) rotate(3deg)", "translateY(0px) rotate(0deg)"]; duration = 2.6;
    } else if (pose === "seated") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-3px) rotate(-3deg)", "translateY(0px) rotate(3.5deg)", "translateY(0px) rotate(0deg)"]; duration = 3.2;
    } else if (pose === "thinking") {
      frames = ["translateY(0px) rotate(0deg)", "translateY(-2px) rotate(-6deg)", "translateY(0px) rotate(5deg)", "translateY(-2px) rotate(-2deg)", "translateY(0px) rotate(0deg)"]; duration = 3;
    } else {
      frames = ["translateY(0px) rotate(0deg)", "translateY(3px) rotate(5deg)", "translateY(-3px) rotate(-3deg)", "translateY(0px) rotate(0deg)"]; duration = 2.6;
    }
    effects.push(animate(figure, { transform: frames }, { duration, ease: frames.map(() => curve) }));
    if (part) {
      const transforms = pose === "welcome"
        ? ["rotate(0deg)", "rotate(-28deg)", "rotate(32deg)", "rotate(-25deg)", "rotate(26deg)", "rotate(-12deg)", "rotate(0deg)"]
        : pose === "guide"
        ? ["translateY(0px) rotate(0deg)", "translateY(-20px) rotate(-5deg)", "translateY(-6px) rotate(5deg)", "translateY(-12px) rotate(-2deg)", "translateY(0px) rotate(0deg)"]
        : ["rotate(0deg)", "rotate(-7deg)", "rotate(5deg)", "rotate(-3deg)", "rotate(0deg)"];
      effects.push(animate(part, { transform: transforms }, { duration, ease: transforms.map(() => curve) }));
    }
    void Promise.all(effects.map(effect => Promise.resolve(effect))).then(() => {
      if (token !== generation) return;
      const next = queued; cancel();
      if (next) play(next); else schedule();
    });
  }
  const sync = () => {
    cancel();
    root.dataset.foldPaused = String(paused);
    button.disabled = !ready || paused || preference.matches;
    toggle.disabled = preference.matches;
    toggle.setAttribute("aria-label", paused ? "Resume mascot animations" : "Pause mascot animations");
    toggle.title = paused ? "Resume mascot animations" : "Pause mascot animations";
    if (eligible()) timer = setTimeout(() => play(), 180);
  };
  const visibility = () => { if (!eligible()) cancel(); else if (!playing) schedule(); };
  const observer = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting && entries[0].intersectionRatio >= .4;
    if (eligible()) play(); else cancel();
  }, { threshold: [0, .4] });
  observer.observe(button);
  button.addEventListener("click", () => play("default", true), { signal: abort.signal });
  const stopHover = hover(button, () => play("default", true));
  toggle.addEventListener("click", () => {
    paused = !paused;
    try { localStorage.setItem(storageKey, String(paused)); } catch { /* Keep the in-page preference. */ }
    controllers.forEach(controller => controller.sync());
  }, { signal: abort.signal });
  const scope = root.closest("[data-panel]") || root.closest("section");
  scope?.querySelectorAll<HTMLElement>("a, [data-period]").forEach(control => {
    control.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") play("encourage"); }, { signal: abort.signal });
    control.addEventListener("focusin", () => play("encourage"), { signal: abort.signal });
    if (control.matches("[data-period]")) control.addEventListener("click", () => play("default", true), { signal: abort.signal });
  });
  if (root.dataset.foldContext === "/help") {
    document.querySelectorAll("[data-question] summary").forEach(summary => summary.addEventListener("click", () => play("encourage"), { signal: abort.signal }));
    document.getElementById("help-search")?.addEventListener("input", () => {
      clearTimeout(reactionTimer);
      reactionTimer = setTimeout(() => {
        const empty = document.getElementById("help-empty");
        play(empty && !empty.hidden ? "curious" : "encourage");
      }, 180);
    }, { signal: abort.signal });
  }
  controllers.push({ sync, visibility, dispose: () => { cancel(); observer.disconnect(); abort.abort(); stopHover(); } });
  sync();
  const loaded = () => { if (!image.naturalWidth) return; ready = true; root.dataset.foldReady = "true"; sync(); };
  if (image.complete) loaded(); else image.addEventListener("load", loaded, { once: true, signal: abort.signal });
});

preference.addEventListener("change", () => controllers.forEach(controller => controller.sync()));
document.addEventListener("visibilitychange", () => controllers.forEach(controller => controller.sync()));
window.addEventListener("storage", event => { if (event.key === storageKey) { paused = event.newValue === "true"; controllers.forEach(controller => controller.sync()); } });
// Hidden demo panels must cancel before native animations try to commit styles.
const changes = new MutationObserver(() => controllers.forEach(controller => controller.visibility()));
changes.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
window.addEventListener("pagehide", event => { controllers.forEach(controller => event.persisted ? controller.visibility() : controller.dispose()); if (!event.persisted) changes.disconnect(); });
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  // A different page in the same tab may have changed this preference.
  try { paused = localStorage.getItem(storageKey) === "true"; } catch { /* Keep the in-page value. */ }
  controllers.forEach(controller => controller.sync());
});
