import { NextRequest } from "next/server";

import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { isAssistedPayEnabled } from "../../../../lib/pay/gate";
import { getMeters } from "../../../../lib/pay/intents";
import { METER_RE } from "../../../../lib/pay/utility";
import { getActiveWorkspaceId } from "../../../../lib/queries";
import { supabaseSession } from "../../../../lib/supabase-session-server";

// GET /api/mobile/meters - the Space's saved electricity meters, main one first.
// POST - save one: { meterNumber, name?, makeDefault }. Same save_meter RPC as
// the web (runs as the caller, so RLS decides).

export const OPTIONS = mobilePostOptions;

async function workspace(): Promise<string> {
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId || !isAssistedPayEnabled(workspaceId)) {
    throw new MobileApiError(403, "feature_disabled", "Assisted Quick Pay is turned off for your account.");
  }
  return workspaceId;
}

export function GET(request: NextRequest) {
  return mobileGet(request, "meters-read", async () => ({ meters: await getMeters(await workspace()) }));
}

export function POST(request: NextRequest) {
  return mobilePost(request, "meters", async (body) => {
    const workspaceId = await workspace();
    const b = (body ?? {}) as Record<string, unknown>;
    const meter = typeof b.meterNumber === "string" ? b.meterNumber.replace(/\s/g, "") : "";
    if (!METER_RE.test(meter)) {
      throw new MobileApiError(422, "invalid_request", "A meter number is 6 to 20 digits.");
    }
    const supabase = await supabaseSession();
    const { error } = await supabase.rpc("save_meter", {
      p_workspace: workspaceId,
      p_meter: meter,
      p_name: typeof b.name === "string" ? b.name.trim().slice(0, 80) || null : null,
      p_make_default: b.makeDefault === true,
    });
    if (error) throw new MobileApiError(422, "not_saved", "Could not save the meter.");
    return { meters: await getMeters(workspaceId) };
  });
}
