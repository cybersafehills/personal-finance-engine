import { supabase } from "@/api/supabase";

import { getAppContent, keepAppContent, readContent } from "./content";

let reading: Promise<void> | null = null;

/** Asks the server whether anything was published since. Quiet: it never shows a message, and never throws. */
export function refreshAppContent(): Promise<void> {
  reading ??= (async () => {
    try {
      if (!supabase) return;
      const { data, error } = await supabase.rpc("app_content", { p_stamp: getAppContent().stamp || null });
      const next = error ? null : readContent(data);
      if (next) keepAppContent(next);
    } catch {
      // No connection: the copy on the phone stays.
    } finally {
      reading = null;
    }
  })();
  return reading;
}
