import { createContext, useContext, type RefObject } from "react";
import type { ViewInstance } from "react-native";
import type { GuideDefinition } from "./definitions";
import type { GuideId, GuideState } from "./model";
export type Anchor = { measure: (callback: (x: number, y: number, w: number, h: number) => void) => void; reveal?: () => void; follow?: () => void };
export type GuidesContextValue = {
  ready: boolean; state: GuideState; definitions: GuideDefinition[]; active: boolean; notice: string | null;
  /** In the account's first week, when it may be shown first steps. */
  isNew: boolean;
  register(id: string, entry: Anchor): () => void;
  start(id: GuideId, replay?: boolean): void;
  offerWelcome(): void;
  /** Home is ready: the welcome tour may be offered, when its turn comes (features/prompts). */
  considerWelcome(): void;
  pause(): void;
  /** An animated tutorial's place. The last step completes it, and a replay never undoes that. */
  saveStep(id: GuideId, index: number): void;
  claimSuggestion(id: GuideId): boolean;
  dismissSuggestion(id: GuideId): void;
};
export const GuidesContext = createContext<GuidesContextValue | null>(null);
export const useGuides = () => useContext(GuidesContext);
export const GuideScrollContext = createContext<((target: RefObject<ViewInstance | null>) => void) | undefined>(undefined);
