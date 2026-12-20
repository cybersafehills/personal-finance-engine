import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { mobileAuthRateLimited } from "../../../../lib/mobile-api";
import { supabaseServer } from "../../../../lib/supabase-server";

const statuses = new Set(["ACCEPTED", "EXPIRED", "DELIVRD", "UNDELIV", "REJECTED", "UNKNOWN"]);
const digest = (value: string) => createHash("sha256").update(value).digest();
export async function POST(request: NextRequest) {
  const secret = process.env.PINDO_DLR_SECRET;
  if (!secret || secret.length < 32 || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (mobileAuthRateLimited("phone-delivery-callback", Date.now(), 120)) return NextResponse.json({ ok: false }, { status: 429 });
  if (Number(request.headers.get("content-length")) > 2048) return NextResponse.json({ ok: false }, { status: 413 });
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  let size = 0;
  if (reader) {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2048) { await reader.cancel(); return NextResponse.json({ ok: false }, { status: 413 }); }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    raw += decoder.decode();
  }
  let body;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const stamp = typeof body?.modified_at === "string" ? body.modified_at : "";
  const offset = process.env.PINDO_DLR_UTC_OFFSET ?? "";
  const withZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp) ? stamp : /^[+-]\d{2}:\d{2}$/.test(offset) ? stamp + offset : "";
  const date = withZone ? new Date(withZone) : null;
  if (typeof body?.sms_id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.sms_id) || !statuses.has(body.status) || !date || !Number.isFinite(date.getTime())) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const { error } = await supabaseServer().rpc("record_phone_sms_receipt", { p_provider_id: body.sms_id, p_delivery: body.status, p_at: date.toISOString() });
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
