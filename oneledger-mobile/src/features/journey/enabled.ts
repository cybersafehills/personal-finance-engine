import { config } from "@/lib/config";

/**
 * The drawn journey replaces the real welcome and questions only when both are switched on:
 * the answers are saved after sign-up by the growth flow, so without it they would be lost.
 */
export const journeyFlow = (): boolean => !!(config.journeyOnboarding && config.growthOnboarding);
