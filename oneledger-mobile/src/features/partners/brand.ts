import { firstOfMonth } from "@/lib/kigali-time";
import { getLocale, INTL_TAG } from "@/i18n";
import type { PartnerCategory, PartnerOffer } from "./model";

/** Mix a #rrggbb colour toward black (negative) or white (positive). */
export function shade(hex: string, amount: number): string {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    const next = amount >= 0 ? v + (255 - v) * amount : v * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(next))).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

export type OfferLook = {
  /** True when the advertiser supplied its own colour; false means the generic category palette. */
  branded: boolean;
  start: string; end: string;
  /** Text and icons placed on the gradient. */
  fg: string; fgMuted: string;
  /** Pill button on the gradient: fill and its label. */
  pill: string; pillText: string;
  /** Solid brand fill for a call-to-action on a neutral surface, and its label. */
  cta: string; ctaText: string;
};

/** How an offer is drawn: the advertiser's own colours when it has them, otherwise the category palette. */
export function offerLook(offer: PartnerOffer, category: { start: string; end: string; muted: string; onSolid: string; ctaText: string }): OfferLook {
  if (!offer.brandColour) {
    return { branded: false, start: category.start, end: category.end, fg: category.onSolid, fgMuted: category.muted, pill: category.onSolid, pillText: category.start, cta: category.start, ctaText: category.onSolid };
  }
  const base = offer.brandColour;
  const end = offer.brandColourAlt ?? shade(base, -0.32);
  const dark = offer.brandText === "dark";
  const fg = dark ? "rgb(17,24,39)" : "rgb(255,255,255)";
  return { branded: true, start: base, end, fg, fgMuted: dark ? "rgba(17,24,39,0.78)" : "rgba(255,255,255,0.82)", pill: fg, pillText: dark ? "rgb(255,255,255)" : base, cta: base, ctaText: fg };
}

export const initialOf = (name: string) => (name.trim().charAt(0) || "•").toUpperCase();
export const CATEGORY_NOUN: Record<PartnerCategory, string> = { Connectivity: "Connectivity", Learning: "Learning", Banking: "Banking" };

export function formatEnds(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : firstOfMonth(date.toLocaleDateString(INTL_TAG[getLocale()], { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
}
