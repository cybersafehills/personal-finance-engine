"use server";

import { revalidatePath } from "next/cache";

import { CREATIVE_SLOTS, HEX, checkImage, isSlot } from "../../../../platform/lib/console/creatives";
import { hashToken } from "../../../lib/credentials";
import { sendPartnerTeamNotice } from "../../../lib/emails";
import { isPortalToken, loadPortal } from "../../../lib/partners/portal";
import { allowRequest } from "../../../lib/rate-limit-db";
import { supabaseServer } from "../../../lib/supabase-server";

// Everything an advertiser can do with their link. The token is checked by the
// database on every call; ids sent by the browser are never trusted to say who
// owns what. Nothing here can approve an ad.

export type Result = { ok: true; message: string; offerId?: string } | { ok: false; message: string };

const BUCKET = "partner-creatives";
const UUID = /^[0-9a-f-]{36}$/;
const str = (f: FormData, k: string, max = 1000) => String(f.get(k) ?? "").trim().slice(0, max);
const no = (message: string): Result => ({ ok: false, message });

const MESSAGES: Record<string, string> = {
  link_unavailable: "This link has expired or was withdrawn. Ask us for a new one.",
  offer_locked: "This ad has been submitted, so it can no longer be changed here.",
  brand_locked: "Your brand look is locked while an ad is in review or live. Write to us to change it.",
  too_many_open: "You have ten ads in progress. Submit or finish one before starting another.",
  invalid_end_date: "The end date must be today or later.",
  financial_pairing: "That category does not match your type of business.",
  not_found: "That ad could not be found.",
};
function friendly(message: string): string {
  for (const key of Object.keys(MESSAGES)) if (message.includes(key)) return MESSAGES[key];
  if (message.includes("violates check constraint")) return "One of the answers is too short, too long or not valid. Check it and try again.";
  return "That didn't go through. Nothing was changed; please try again.";
}

/** The hashed token, or null when it is malformed or this link is being hammered. */
async function gate(token: string): Promise<string | null> {
  if (typeof token !== "string" || !isPortalToken(token)) return null;
  const hash = await hashToken(token);
  return await allowRequest("advertiser-write", hash, 120, 3600) ? hash : null;
}
const BLOCKED = "Too many changes in a short time, or the link is not valid. Wait a few minutes and try again.";

export async function saveAd(token: string, offerId: string | null, form: FormData): Promise<Result> {
  const hash = await gate(token);
  if (!hash) return no(BLOCKED);
  if (offerId !== null && !UUID.test(offerId)) return no(MESSAGES.not_found);
  const ends = str(form, "ends_on", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ends)) return no("Choose an end date.");
  const category = str(form, "category", 20);
  const disclosure = str(form, "disclosure", 600);
  if (category === "Banking" && disclosure.length < 40) return no("Write a financial disclosure of at least 40 characters.");
  const { data, error } = await supabaseServer().rpc("partner_portal_offer_save", {
    p_token_hash: hash, p_offer_id: offerId, p_category: category,
    p_title: str(form, "title", 80), p_benefit: str(form, "benefit", 160), p_eligibility: str(form, "eligibility", 300),
    p_terms: str(form, "terms"), p_destination_url: str(form, "destination", 500), p_ends_on: ends,
    p_home_featured: form.get("home_featured") === "on",
    p_financial_disclosure: category === "Banking" ? disclosure : null,
  });
  if (error) return no(friendly(error.message));
  revalidatePath(`/advertiser/${token}`, "layout");
  return { ok: true, message: "Saved.", offerId: data as string };
}

export async function saveBrandLook(token: string, form: FormData): Promise<Result> {
  const hash = await gate(token);
  if (!hash) return no(BLOCKED);
  const colour = str(form, "brand_colour", 7), alt = str(form, "brand_colour_alt", 7), text = str(form, "brand_text", 5);
  if ((colour && !HEX.test(colour)) || (alt && !HEX.test(alt)) || !["light", "dark"].includes(text)) return no("Colours must look like #1A2B3C.");
  const db = supabaseServer();
  let logoPath: string | null = null;
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) {
    // Check the lock before storing anything: the file's folder is the advertiser's own.
    const current = await loadPortal(token);
    if (current.kind !== "ok") return no(MESSAGES.link_unavailable);
    if (current.portal.brand_locked) return no(MESSAGES.brand_locked);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkImage(bytes, "logo");
    if (!check.ok) return no(check.message);
    logoPath = `${current.portal.advertiser_id}/logo-${crypto.randomUUID()}.${check.ext}`;
    const up = await db.storage.from(BUCKET).upload(logoPath, bytes, { contentType: mime(check.ext), upsert: false });
    if (up.error) return no("The logo could not be uploaded. Please try again.");
  }
  const { data: old, error } = await db.rpc("partner_portal_brand_set", {
    p_token_hash: hash, p_website_url: str(form, "website", 500), p_app_url: str(form, "app_url", 500),
    p_brand_colour: colour, p_brand_colour_alt: alt, p_brand_text: text, p_logo_path: logoPath,
  });
  if (error) {
    if (logoPath) await db.storage.from(BUCKET).remove([logoPath]);
    return no(friendly(error.message));
  }
  if (old) await db.storage.from(BUCKET).remove([old as string]);
  revalidatePath(`/advertiser/${token}`, "layout");
  return { ok: true, message: "Brand look saved." };
}

const mime = (ext: "png" | "jpg" | "webp") => ext === "jpg" ? "image/jpeg" : `image/${ext}`;

export async function saveBanner(token: string, offerId: string, slot: string, form: FormData): Promise<Result> {
  const hash = await gate(token);
  if (!hash) return no(BLOCKED);
  if (!UUID.test(offerId) || !isSlot(slot)) return no(MESSAGES.not_found);
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return no("Choose an image file first.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkImage(bytes, slot);
  if (!check.ok) return no(check.message);
  // The bucket is public, so nothing is stored for an ad this link cannot edit.
  const current = await loadPortal(token);
  const offer = current.kind === "ok" ? current.portal.offers.find((o) => o.id === offerId) : undefined;
  if (!offer) return no(current.kind === "ok" ? MESSAGES.not_found : MESSAGES.link_unavailable);
  if (offer.status !== "draft" && offer.status !== "changes_requested") return no(MESSAGES.offer_locked);
  const db = supabaseServer();
  const path = `${offerId}/${slot}-${crypto.randomUUID()}.${check.ext}`;
  const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: mime(check.ext), upsert: false });
  if (up.error) return no("The image could not be uploaded. Please try again.");
  const { data: old, error } = await db.rpc("partner_portal_asset_set", {
    p_token_hash: hash, p_offer_id: offerId, p_slot: slot, p_path: path,
    p_width: check.width, p_height: check.height, p_bytes: bytes.length,
  });
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    return no(friendly(error.message));
  }
  if (old) await db.storage.from(BUCKET).remove([old as string]);
  revalidatePath(`/advertiser/${token}`, "layout");
  return { ok: true, message: `${CREATIVE_SLOTS[slot].label} saved.` };
}

export async function removeBanner(token: string, offerId: string, slot: string): Promise<Result> {
  const hash = await gate(token);
  if (!hash) return no(BLOCKED);
  if (!UUID.test(offerId) || !isSlot(slot)) return no(MESSAGES.not_found);
  const db = supabaseServer();
  const { data: old, error } = await db.rpc("partner_portal_asset_set", { p_token_hash: hash, p_offer_id: offerId, p_slot: slot });
  if (error) return no(friendly(error.message));
  if (old) await db.storage.from(BUCKET).remove([old as string]);
  revalidatePath(`/advertiser/${token}`, "layout");
  return { ok: true, message: "Banner removed." };
}

export async function submitAd(token: string, offerId: string): Promise<Result> {
  const hash = await gate(token);
  if (!hash) return no(BLOCKED);
  if (!UUID.test(offerId)) return no(MESSAGES.not_found);
  const { data: ref, error } = await supabaseServer().rpc("partner_portal_submit", { p_token_hash: hash, p_offer_id: offerId });
  if (error) return no(friendly(error.message));
  const current = await loadPortal(token);
  if (current.kind === "ok") {
    const offer = current.portal.offers.find((o) => o.id === offerId);
    await sendPartnerTeamNotice({
      subject: `Ad ${ref} is waiting for review: ${current.portal.advertiser}`,
      heading: "An advertiser submitted an ad",
      rows: [
        { label: "Advertiser", value: current.portal.advertiser },
        { label: "Reference", value: String(ref) },
        { label: "Headline", value: offer?.title ?? "" },
      ],
      consolePath: `/platform/partners/${offerId}`,
    });
  }
  revalidatePath(`/advertiser/${token}`, "layout");
  return { ok: true, message: `Submitted. Your reference is ${ref}.` };
}
