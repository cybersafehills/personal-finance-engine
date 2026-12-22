import "server-only";

import type { CreativeSlot } from "../../../platform/lib/console/creatives";
import { hashToken } from "../credentials";
import { allowRequest, requestIp } from "../rate-limit-db";
import { supabaseServer } from "../supabase-server";

// Reads for the advertiser's private page (/advertiser/<token>). The database
// functions are service_role only and scope everything to the link's advertiser.

export type PortalAsset = { path: string; width: number; height: number; bytes: number };
export type PortalOffer = {
  id: string; ref: string;
  status: "draft" | "in_review" | "changes_requested" | "approved" | "paused" | "ended" | "rejected";
  category: string; title: string; benefit: string; eligibility: string; terms: string;
  destination_url: string; ends_on: string; home_featured: boolean; financial_disclosure: string | null;
  expired: boolean; updated_at: string; review_note: string | null;
  assets: Partial<Record<CreativeSlot, PortalAsset>>;
};
export type Portal = {
  advertiser_id: string; advertiser: string; kind: string; expires_at: string;
  website_url: string | null; app_url: string | null; brand_colour: string | null; brand_colour_alt: string | null;
  brand_text: "light" | "dark"; logo_path: string | null; brand_locked: boolean; offers: PortalOffer[];
};
export type PortalResult = { kind: "ok"; portal: Portal } | { kind: "unavailable" | "limited" | "error" };

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const isPortalToken = (token: string) => TOKEN.test(token);

export async function loadPortal(token: string): Promise<PortalResult> {
  if (!isPortalToken(token)) return { kind: "unavailable" };
  if (!await allowRequest("advertiser-view", await requestIp(), 120, 60)) return { kind: "limited" };
  const { data, error } = await supabaseServer().rpc("partner_portal_view", { p_token_hash: await hashToken(token) });
  if (error) {
    if (error.message.includes("link_unavailable")) return { kind: "unavailable" };
    console.error("advertiser: load failed", error.code);
    return { kind: "error" };
  }
  return { kind: "ok", portal: data as Portal };
}

export const EDITABLE = new Set(["draft", "changes_requested"]);
