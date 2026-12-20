import type { ReactNode } from "react";

import { useMessages } from "@/i18n/messages";
import { MinimalPaletteScope } from "@/theme/ThemeProvider";

import { useAppExperience } from "./ExperienceLaunch";

/**
 * Minimal mode is the Express experience's look (docs/app-experiences/09_MINIMAL_MODE.md):
 * three tabs, opens on Pay, quiet palette. True only when it really applies: the
 * feature is on for this person, they chose it, and Pay can open. Otherwise Classic.
 */
export function useMinimalMode(): boolean {
  return useAppExperience().effective === "express";
}

/** Draws the signed-in area with the Minimal palettes while Minimal is in effect. */
export function MinimalThemeScope({ children }: { children: ReactNode }) {
  const minimal = useMinimalMode();
  return <MinimalPaletteScope active={minimal}>{children}</MinimalPaletteScope>;
}

/**
 * The phone's wording for the two experiences, in the chosen language. On the phone Express
 * is shown as Minimal mode, with its own layout; the web keeps the shared wording.
 */
export function useMobileExperienceCopy() {
  const words = useMessages().insights;
  const copy = words.experience;
  return {
    ...copy,
    options: {
      ...copy.options,
      express: { ...copy.options.express, label: words.appStyle.minimal, description: words.appStyle.minimalDescription },
    },
  };
}
