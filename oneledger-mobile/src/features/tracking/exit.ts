import { router } from "expo-router";
import { createContext, useContext } from "react";

/** Where leaving the tracking setup goes. Onboarding shows it with no page behind, so it says. */
export const TrackingExit = createContext<() => void>(() => router.back());
export const useTrackingExit = () => useContext(TrackingExit);
