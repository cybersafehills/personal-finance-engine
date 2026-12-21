// Banner sizes the brand must design to. These mirror the proportions the customer
// app draws each placement at (and the database re-checks them in
// console_partner_asset_set), so what staff upload is what users see, uncropped.
export type CreativeSlot = "wide" | "square" | "bar" | "tall" | "hero";

export const CREATIVE_SLOTS: Record<CreativeSlot, { label: string; where: string; width: number; height: number; note: string }> = {
  wide: { label: "Wide banner", where: "Home, and any placement set to Wide", width: 1284, height: 600, note: "Keep key text and logo inside the centre 90%; the app rounds the corners." },
  square: { label: "Square card", where: "Pay a person / Pay a merchant (shown in pairs), and Half", width: 800, height: 800, note: "Shown at about half the screen width, so keep text large." },
  bar: { label: "Slim bar", where: "Plan and Transactions", width: 1200, height: 188, note: "One line only. If you skip it, the app builds a bar from your logo, colour and headline." },
  tall: { label: "Tall card", where: "Any placement set to Tall", width: 1000, height: 1250, note: "4:5 portrait." },
  hero: { label: "Offer image", where: "Top of the offer pop-up and full offer page", width: 1600, height: 900, note: "16:9. Shown behind the title, so leave the lower third calm." },
};
export const CREATIVE_SLOT_ORDER: CreativeSlot[] = ["wide", "square", "bar", "tall", "hero"];
export const LOGO_SPEC = { width: 512, height: 512, label: "Logo", note: "Square, 512 × 512, a transparent PNG works best." };

export const MAX_BYTES = 2 * 1024 * 1024;
export const RATIO_TOLERANCE = 0.03;
export const MIME_EXT: Record<string, "png" | "jpg" | "webp"> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export const isSlot = (v: string): v is CreativeSlot => v in CREATIVE_SLOTS;

/** Read width/height from the file header. Returns null if the bytes are not a PNG, JPEG or WebP we can measure. */
export function imageSize(b: Uint8Array): { width: number; height: number; mime: string } | null {
  const u16 = (o: number) => (b[o] << 8) | b[o + 1];
  const u32 = (o: number) => ((b[o] * 2 ** 24) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { width: u32(16), height: u32(20), mime: "image/png" };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const marker = b[o + 1];
      if (marker === 0xff) { o++; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { o += 2; continue; }
      const len = u16(o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: u16(o + 5), width: u16(o + 7), mime: "image/jpeg" };
      }
      o += 2 + len;
    }
    return null;
  }
  const ascii = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (b.length > 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const kind = ascii(12, 4);
    if (kind === "VP8X") return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)), mime: "image/webp" };
    if (kind === "VP8 ") return { width: (b[26] | (b[27] << 8)) & 0x3fff, height: (b[28] | (b[29] << 8)) & 0x3fff, mime: "image/webp" };
    if (kind === "VP8L") { const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] * 2 ** 24); return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff), mime: "image/webp" }; }
  }
  return null;
}

export type CheckResult = { ok: true; width: number; height: number; ext: "png" | "jpg" | "webp" } | { ok: false; message: string };

/** Is this file acceptable for a slot (or the logo, slot = "logo")? Checks type, weight, proportions and minimum pixel size. */
export function checkImage(bytes: Uint8Array, slot: CreativeSlot | "logo"): CheckResult {
  if (bytes.length === 0) return { ok: false, message: "Choose an image file." };
  if (bytes.length > MAX_BYTES) return { ok: false, message: "That file is over 2 MB. Export a lighter PNG, JPEG or WebP." };
  const size = imageSize(bytes);
  if (!size || size.width < 1 || size.height < 1) return { ok: false, message: "Only PNG, JPEG or WebP images are accepted." };
  const spec = slot === "logo" ? LOGO_SPEC : CREATIVE_SLOTS[slot];
  const want = spec.width / spec.height, got = size.width / size.height;
  if (Math.abs(got / want - 1) > RATIO_TOLERANCE) {
    return { ok: false, message: `${spec.label} must be ${spec.width} × ${spec.height} (or the same shape at 2× or 3×). This file is ${size.width} × ${size.height}.` };
  }
  if (size.width < spec.width / 2) return { ok: false, message: `That image is too small and would look blurry. Minimum ${Math.round(spec.width / 2)} px wide.` };
  return { ok: true, width: size.width, height: size.height, ext: MIME_EXT[size.mime] };
}

export const HEX = /^#[0-9a-fA-F]{6}$/;
/** Which text colour reads on a brand colour: the one with more contrast. */
export function suggestTextMode(hex: string): "light" | "dark" {
  if (!HEX.test(hex)) return "light";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? "light" : "dark";
}

export const creativeUrl = (path: string | null | undefined) => (path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/partner-creatives/${path}` : null);
