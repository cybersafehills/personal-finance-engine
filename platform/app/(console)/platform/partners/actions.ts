"use server";

import { requireSession } from "../../../../lib/console/access";
import { friendlyError } from "../../../../lib/console/errors";
import { back } from "../../../../lib/console/flash";
import { CREATIVE_SLOTS, HEX, checkImage, isSlot } from "../../../../lib/console/creatives";

const UUID = /^[0-9a-f-]{36}$/i;
const KINDS = ["brand", "agency", "organization", "financial_provider"];
const CATS = ["Connectivity", "Learning", "Banking"];
const DECISIONS = ["approve", "request_changes", "reject", "pause", "resume", "end"];
const FORMATS = ["wide", "square", "tall", "bar"];
const PLACEMENTS = ["home", "pay-person", "pay-merchant", "plan", "transactions", "more"];
const str = (f: FormData, k: string, max = 1000) => String(f.get(k) ?? "").slice(0, max);

export async function submitOffer(form: FormData) {
  const session = await requireSession();
  const kind = str(form, "kind", 20), category = str(form, "category", 20), ends = str(form, "ends_on", 10);
  if (!KINDS.includes(kind) || !CATS.includes(category) || !/^\d{4}-\d{2}-\d{2}$/.test(ends)) back("/platform/partners", "err", "Choose the advertiser type, category and an end date.");
  const { data, error } = await session.supabase.rpc("console_partner_offer_create", {
    p_advertiser_name: str(form, "advertiser", 120), p_advertiser_kind: kind, p_category: category,
    p_title: str(form, "title", 80), p_benefit: str(form, "benefit", 160), p_eligibility: str(form, "eligibility", 300),
    p_terms: str(form, "terms"), p_destination_url: str(form, "destination", 500), p_ends_on: ends,
    p_home_featured: form.get("home_featured") === "on", p_financial_disclosure: str(form, "disclosure", 600) || null,
  });
  if (error) back("/platform/partners", "err", friendlyError(error.message));
  back(`/platform/partners/${data}`, "ok", "Offer submitted for review.");
}

export async function decideOffer(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 36), decision = str(form, "decision", 20);
  if (!UUID.test(id) || !DECISIONS.includes(decision)) back("/platform/partners", "err", "Unknown offer or decision.");
  const { error } = await session.supabase.rpc("console_partner_offer_decide", { p_id: id, p_decision: decision, p_note: str(form, "note", 500) || null });
  back(`/platform/partners/${id}`, error ? "err" : "ok", error ? friendlyError(error.message) : "Decision recorded.");
}

export async function savePlacement(form: FormData) {
  const session = await requireSession();
  const id = str(form, "id", 20), format = str(form, "format", 10), mode = str(form, "mode", 10);
  const interval = Number(str(form, "interval", 3));
  if (!PLACEMENTS.includes(id) || !FORMATS.includes(format) || !["static", "carousel"].includes(mode) || !Number.isInteger(interval)) back("/platform/partners/placements", "err", "Check the placement settings.");
  const offerIds = form.getAll("offers").map(String).filter((x) => UUID.test(x));
  const { error } = await session.supabase.rpc("console_partner_placement_set", {
    p_id: id, p_enabled: form.get("enabled") === "on", p_format: format, p_mode: mode,
    p_interval_sec: interval, p_loop: form.get("loop") === "on", p_offer_ids: offerIds,
  });
  back("/platform/partners/placements", error ? "err" : "ok", error ? friendlyError(error.message) : "Placement saved.");
}

export async function setDelivery(form: FormData) {
  const session = await requireSession();
  const enabled = str(form, "enabled", 5) === "true";
  const { error } = await session.supabase.rpc("console_partner_delivery_set", { p_enabled: enabled });
  back("/platform/partners/placements", error ? "err" : "ok", error ? friendlyError(error.message) : enabled ? "Delivery is ON. Approved offers can now reach users." : "Delivery is OFF. No sponsored content reaches users.");
}

export async function setMeasurement(form: FormData) {
  const session = await requireSession();
  const enabled = str(form, "enabled", 5) === "true";
  const { error } = await session.supabase.rpc("console_partner_measurement_set", { p_enabled: enabled });
  back("/platform/partners/placements", error ? "err" : "ok", error ? friendlyError(error.message) : enabled ? "Counting is ON. The apps now report anonymous totals." : "Counting is OFF. Nothing new is recorded.");
}

const BUCKET = "partner-creatives";
const PATH_OK = (id: string, prefix: string, path: string) => path.startsWith(`${id}/${prefix}-`) && /^[0-9a-f-]{36}\/[a-z]+-[0-9a-f-]{36}\.(png|jpg|webp)$/.test(path);

/** Brand look-and-feel: colours, links and (optionally) a new logo. */
export async function saveBrand(form: FormData) {
  const session = await requireSession();
  const offerId = str(form, "offer_id", 36), advertiserId = str(form, "advertiser_id", 36);
  const here = `/platform/partners/${offerId}`;
  if (!UUID.test(offerId) || !UUID.test(advertiserId)) back("/platform/partners", "err", "Unknown offer.");
  const colour = str(form, "brand_colour", 7).trim(), alt = str(form, "brand_colour_alt", 7).trim(), text = str(form, "brand_text", 5);
  if ((colour && !HEX.test(colour)) || (alt && !HEX.test(alt)) || !["light", "dark"].includes(text)) back(here, "err", "Colours must look like #1A2B3C.");
  let logoPath: string | null = null;
  const file = form.get("logo");
  if (file instanceof File && file.size > 0) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkImage(bytes, "logo");
    if (!check.ok) back(here, "err", check.message);
    else {
      logoPath = `${advertiserId}/logo-${crypto.randomUUID()}.${check.ext}`;
      const up = await session.supabase.storage.from(BUCKET).upload(logoPath, bytes, { contentType: file.type, upsert: false });
      if (up.error) back(here, "err", "The logo could not be uploaded. Nothing was changed; try again.");
    }
  }
  const { error } = await session.supabase.rpc("console_partner_brand_set", {
    p_advertiser_id: advertiserId, p_website_url: str(form, "website", 500).trim(), p_app_url: str(form, "app_url", 500).trim(),
    p_brand_colour: colour, p_brand_colour_alt: alt, p_brand_text: text, p_logo_path: logoPath, p_clear_logo: form.get("clear_logo") === "on",
  });
  if (error && logoPath) await session.supabase.storage.from(BUCKET).remove([logoPath]);
  back(here, error ? "err" : "ok", error ? friendlyError(error.message) : "Brand look and feel saved.");
}

/** Upload (or replace) the banner a brand designed for one placement size. */
export async function uploadCreative(form: FormData) {
  const session = await requireSession();
  const offerId = str(form, "offer_id", 36), slot = str(form, "slot", 10), oldPath = str(form, "old_path", 200);
  const here = `/platform/partners/${offerId}`;
  if (!UUID.test(offerId) || !isSlot(slot)) back("/platform/partners", "err", "Unknown offer or banner size.");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) back(here, "err", "Choose an image file first.");
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  const check = checkImage(bytes, slot as keyof typeof CREATIVE_SLOTS);
  if (!check.ok) back(here, "err", check.message);
  else {
    const path = `${offerId}/${slot}-${crypto.randomUUID()}.${check.ext}`;
    const up = await session.supabase.storage.from(BUCKET).upload(path, bytes, { contentType: (file as File).type, upsert: false });
    if (up.error) back(here, "err", "The image could not be uploaded. Nothing was changed; try again.");
    const { error } = await session.supabase.rpc("console_partner_asset_set", { p_offer_id: offerId, p_slot: slot, p_path: path, p_width: check.width, p_height: check.height, p_bytes: bytes.length });
    if (error) { await session.supabase.storage.from(BUCKET).remove([path]); back(here, "err", friendlyError(error.message)); }
    if (oldPath && PATH_OK(offerId, slot, oldPath)) await session.supabase.storage.from(BUCKET).remove([oldPath]);
    back(here, "ok", `${CREATIVE_SLOTS[slot as keyof typeof CREATIVE_SLOTS].label} saved.`);
  }
}

export async function clearCreative(form: FormData) {
  const session = await requireSession();
  const offerId = str(form, "offer_id", 36), slot = str(form, "slot", 10), oldPath = str(form, "old_path", 200);
  const here = `/platform/partners/${offerId}`;
  if (!UUID.test(offerId) || !isSlot(slot)) back("/platform/partners", "err", "Unknown offer or banner size.");
  const { error } = await session.supabase.rpc("console_partner_asset_clear", { p_offer_id: offerId, p_slot: slot });
  if (!error && oldPath && PATH_OK(offerId, slot, oldPath)) await session.supabase.storage.from(BUCKET).remove([oldPath]);
  back(here, error ? "err" : "ok", error ? friendlyError(error.message) : "Banner removed.");
}
