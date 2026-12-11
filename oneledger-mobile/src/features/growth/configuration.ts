import { config } from "@/lib/config";
import { withTimeout } from "@/lib/with-timeout";
import { questionOrder, type OptionalQuestion } from "./flow";

/** Only public approved optional-question ordering; no code, identity or billing fields. */
export async function loadGrowthConfiguration(): Promise<{id:string;order:OptionalQuestion[]} | null> {
  if (!config.apiBaseUrl || !config.growthOnboarding) return null;
  try {
    return await withTimeout(async signal => {
      const response = await fetch(`${config.apiBaseUrl}/api/growth/configuration`, {signal, credentials:"omit"});
      if (!response.ok) return null;
      const data = await response.json();
      if (!data.configuration || typeof data.configuration.id !== "string" || !/^[0-9a-f-]{36}$/i.test(data.configuration.id)) return null;
      return {id:data.configuration.id,order:questionOrder(data.configuration.question_order)};
    },2500);
  } catch { return null; }
}
