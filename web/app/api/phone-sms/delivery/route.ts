import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "../../../../lib/supabase-server";

const statuses = new Set(["ACCEPTED", "EXPIRED", "DELIVRD", "UNDELIV", "REJECTED", "UNKNOWN"]);
const digest = (value: string) => createHash("sha256").update(value).digest();
export async function POST(request: NextRequest) {
  const secret = process.env.PINDO_DLR_SECRET;
  if (!secret || secret.length < 32 || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (Number(request.headers.get("content-length")) > 2048) return NextResponse.json({ ok: false }, { status: 413 });
  const raw = await request.text();
  if (raw.length > 2048) return NextResponse.json({ ok: false }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const date = typeof body?.modified_at === "string" ? new Date(body.modified_at) : null;
  if (typeof body?.sms_id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.sms_id) || !statuses.has(body.status) || !date || !Number.isFinite(date.getTime())) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const { error } = await supabaseServer().rpc("record_phone_sms_receipt", { p_provider_id: body.sms_id, p_delivery: body.status, p_at: date.toISOString() });
  return NextResponse.json({ ok: !error }, { status: error ? 503 : 200 });
}
