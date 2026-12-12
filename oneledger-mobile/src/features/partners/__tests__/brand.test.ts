import { offerLook, shade, formatEnds } from "../brand";
import type { PartnerOffer } from "../model";

const category = { start: "#35256c", end: "#14142e", muted: "#f0edf9", onSolid: "#ffffff", ctaText: "#ffffff" };
const offer = (extra: Partial<PartnerOffer> = {}): PartnerOffer => ({ id: "o", brandId: "b", brand: "Acme", category: "Learning", title: "T", benefit: "B", eligibility: "E", terms: "Terms", destination: "https://acme.example", endsOn: "2026-12-14", country: "Rwanda", language: "English", homeFeatured: false, ...extra });

it("uses the category palette when the brand has no colour", () => {
  const look = offerLook(offer(), category);
  expect(look.branded).toBe(false);
  expect(look.start).toBe("#35256c");
});
it("uses the brand's own colours and picks readable text", () => {
  const dark = offerLook(offer({ brandColour: "#123456" }), category);
  expect(dark.branded).toBe(true);
  expect([dark.start, dark.fg, dark.cta]).toEqual(["#123456", "rgb(255,255,255)", "#123456"]);
  const light = offerLook(offer({ brandColour: "#FFD400", brandText: "dark" }), category);
  expect([light.fg, light.pillText]).toEqual(["rgb(17,24,39)", "rgb(255,255,255)"]);
  expect(offerLook(offer({ brandColour: "#123456", brandColourAlt: "#abcdef" }), category).end).toBe("#abcdef");
});
it("shades toward black and white", () => {
  expect(shade("#808080", -0.5)).toBe("#404040");
  expect(shade("#000000", 1)).toBe("#ffffff");
});
it("formats the real end date", () => { expect(formatEnds("2026-12-14")).toBe("14 Dec 2026"); });
