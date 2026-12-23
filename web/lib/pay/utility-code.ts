import "server-only";

import {
  isUtilityService,
  matchUtilityCode,
  type UtilityCode,
  type UtilityNetwork,
} from "../../shared/utility-services";
import type { ParamSpec } from "../ussd/capability";
import { supabaseSession } from "../supabase-session-server";

type Row = Omit<UtilityCode, "provider" | "parameters"> & {
  provider: UtilityCode["provider"] | UtilityCode["provider"][];
  parameters: (UtilityCode["parameters"][number] & { kind: ParamSpec["kind"] })[] | null;
};

/** The one published code for paying this company from this network, or null. Same rules as the app. */
export async function findUtilityCode(service: string, provider: string, network: UtilityNetwork | null) {
  if (!isUtilityService(service) || !network) return null;
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("service_codes")
    .select(
      `id, intent, state, effective_from, effective_to, ussd_template, accepts_parameters, supported_networks,
       provider:service_providers!inner(slug, display_name),
       parameters:service_code_parameters(key, kind, required, format_regex, min_length, max_length)`,
    )
    .eq("intent", service);
  if (error) {
    console.error("findUtilityCode failed:", error.message);
    return null;
  }
  const codes = ((data ?? []) as unknown as Row[]).map((r) => ({
    ...r,
    provider: Array.isArray(r.provider) ? r.provider[0] : r.provider,
    parameters: r.parameters ?? [],
  })).filter((c) => c.provider);
  const match = matchUtilityCode(codes, { service, provider, network });
  return match.kind === "found" ? match.code : null;
}
