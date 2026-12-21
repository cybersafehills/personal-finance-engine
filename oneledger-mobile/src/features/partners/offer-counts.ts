import { supabase } from "@/api/supabase";
import { createOfferCounter } from "./counts";

/** The app's one counter. Plain numbers per offer and place, sent only while the owner has counting on. */
export const offerCounts = createOfferCounter(async rows => {
  if (!supabase) return;
  await supabase.rpc("partner_count", { p_counts: rows });
});
