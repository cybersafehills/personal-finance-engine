import { createContext, useContext } from "react";
import { initialPartnerPreview, type PartnerOffer, type PartnerPreviewState } from "./model";
import type { CountSurface } from "./counts";

// Kept in its own module that is rarely edited: if hot reload re-evaluated this file next to the
// provider, Home and the provider could end up holding two different contexts and Home would see "off".
export type PreviewContext = {
  state: PartnerPreviewState; today: string;
  /** "preview" = fictional design-review offers (development only); "live" = owner-approved offers from the platform; "off" = nothing. */
  mode: "preview" | "live" | "off";
  /** The offers this mode can show. */
  catalog: readonly PartnerOffer[];
  start(): void; stop(): void; reset(): void;
  update(patch: Partial<Omit<PartnerPreviewState, "enabled">>): void;
  dismissHome(): void; hideBrand(id: string): void; unhideBrand(id: string): void;
  /** The offer shown in the pop-up sheet over whatever screen the user is on, or null. */
  activeOffer: PartnerOffer | null; openOffer(offer: PartnerOffer, from?: CountSurface): void; closeOffer(): void;
};
export const DEFAULT_PREVIEW = initialPartnerPreview();
const noop = () => {};
export const PartnerPreviewContext = createContext<PreviewContext>({ state: DEFAULT_PREVIEW, today: "", mode: "off", catalog: [], start: noop, stop: noop, reset: noop, update: noop, dismissHome: noop, hideBrand: noop, unhideBrand: noop, activeOffer: null, openOffer: noop, closeOffer: noop });
export const usePartnerPreview = () => useContext(PartnerPreviewContext);
/** Which place a sponsored card sits in, for the anonymous counts. Cards outside a placement are on the Offers list. */
export const OfferSurfaceContext = createContext<CountSurface>("offers");
export const useOfferSurface = () => useContext(OfferSurfaceContext);
