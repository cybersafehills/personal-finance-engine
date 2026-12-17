// Day or night: how the drawn journey and the sign-in screens look. The person picks it with the
// sun/moon button; it is kept on this phone. Night is the default (the journey's own look).
import { useSyncExternalStore } from "react";

import { deviceStore } from "@/lib/device-store";
import { journey } from "@/theme/journey-art";

export type JourneyLook = "night" | "day";

export const JOURNEY_LOOK_KEY = "oneledger.journey_look";

let current: JourneyLook = "night";
let loaded = false;
let chosen = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load() {
  if (loaded) return;
  loaded = true;
  void deviceStore.get(JOURNEY_LOOK_KEY).then((saved) => {
    // A choice made while this was loading wins over what was saved before.
    if (chosen || (saved !== "day" && saved !== "night") || saved === current) return;
    current = saved;
    emit();
  }).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setJourneyLook(look: JourneyLook) {
  chosen = true;
  if (look === current) return;
  current = look;
  emit();
  void deviceStore.set(JOURNEY_LOOK_KEY, look).catch(() => {});
}

export function useJourneyLook(): JourneyLook {
  load();
  return useSyncExternalStore(subscribe, () => current, () => current);
}

/** Text drawn straight on the sky, and the backing for a row that sits over the path. */
export function journeyInk(look: JourneyLook) {
  return look === "night"
    ? { ink: journey.nightInk, panel: journey.nightPanel, track: "rgba(250,247,239,0.24)", bar: "light" as const }
    : { ink: journey.dayInk, panel: journey.dayPanel, track: "rgba(42,54,17,0.16)", bar: "dark" as const };
}

export function useJourneyInk() {
  return journeyInk(useJourneyLook());
}

export function resetJourneyLookForTests() {
  current = "night";
  loaded = false;
  chosen = false;
  listeners.clear();
}
