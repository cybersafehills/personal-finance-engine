import { router } from "expo-router";
import { useEffect } from "react";

import { takeAfterSetupRoute } from "./after-setup";

/** Opens the screen the person chose at the end of the account questions, once the app is up. */
export function AfterSetupRoute() {
  useEffect(() => {
    const path = takeAfterSetupRoute();
    if (!path) return;
    const timer = setTimeout(() => router.push(path as never), 250);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
