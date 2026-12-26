import { useState } from "react";
import { Linking } from "react-native";

import { config } from "@/lib/config";

/** Opens the Terms of Use on the website: the app has no copy of its own. `failed` when the phone couldn't open it. */
export function useTermsLink() {
  const [failed, setFailed] = useState(false);
  async function open() {
    setFailed(false);
    try { await Linking.openURL(`${config.apiBaseUrl}/legal/terms`); }
    catch { setFailed(true); }
  }
  return { open, failed };
}
