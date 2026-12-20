import type { ReactNode } from "react";

import { MinimalPaletteScope } from "@/theme/ThemeProvider";

import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";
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
 * The phone's wording for the two experiences. On the phone Express is shown as
 * Minimal mode, with its own layout; the web keeps the shared wording.
 */
export const MOBILE_EXPERIENCE_COPY = {
  ...APP_EXPERIENCE_COPY,
  options: {
    ...APP_EXPERIENCE_COPY.options,
    express: {
      ...APP_EXPERIENCE_COPY.options.express,
      label: "Minimal",
      description: "Three tabs: Pay, Activity and More. A calm, simple layout; everything else stays under More.",
    },
  },
} as const;
