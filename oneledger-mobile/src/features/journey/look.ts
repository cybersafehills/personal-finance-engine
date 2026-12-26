// Day or night: how the drawn journey and the sign-in screens look. The phone's clock decides:
// Day from 06:00 to 17:59, Night from 18:00 to 05:59, and it turns over by itself at six.
// The sun/moon button flips it for now; that lasts until the clock's own look next changes,
// so nobody is left in a dark scene at noon because of a tap the night before.
import { useSyncExternalStore } from "react";

import { journey } from "@/theme/journey-art";

export type JourneyLook = "night" | "day";

/** The look the clock gives: Day from 06:00 up to 18:00 local time, Night otherwise. */
export function lookAt(date: Date): JourneyLook {
  const hour = date.getHours();
  return hour >= 6 && hour < 18 ? "day" : "night";
}

let now: () => Date = () => new Date();
let fromClock: JourneyLook = lookAt(now());
let override: JourneyLook | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

const current = (): JourneyLook => override ?? fromClock;

function tick() {
  const next = lookAt(now());
  if (next === fromClock) return;
  const before = current();
  fromClock = next;
  // The clock turned over: a tap made in the other half of the day no longer applies.
  override = null;
  if (current() !== before) listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  tick();
  if (!timer) timer = setInterval(tick, 30_000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** The sun/moon button: show the other look until the clock next changes it. */
export function setJourneyLook(look: JourneyLook) {
  const before = current();
  override = look === fromClock ? null : look;
  if (current() !== before) listeners.forEach((l) => l());
}

export function useJourneyLook(): JourneyLook {
  return useSyncExternalStore(subscribe, current, current);
}

/** Text drawn straight on the sky, and the backing for a row that sits over the path. */
export function journeyInk(look: JourneyLook) {
  return look === "night"
    ? { ink: journey.nightInk, panel: journey.nightPanel, link: journey.nightLink, track: "rgba(250,247,239,0.24)", bar: "light" as const }
    : { ink: journey.dayInk, panel: journey.dayPanel, link: journey.dayLink, track: "rgba(42,54,17,0.16)", bar: "dark" as const };
}

export function useJourneyInk() {
  return journeyInk(useJourneyLook());
}

/** Tests: start fresh, reading the time from `clock` (the real clock when left out). */
export function resetJourneyLookForTests(clock: () => Date = () => new Date()) {
  now = clock;
  fromClock = lookAt(now());
  override = null;
  if (timer) clearInterval(timer);
  timer = null;
  listeners.clear();
}

/** Tests: check the clock now, as the half-minute timer would. */
export function tickJourneyLookForTests() {
  tick();
}
