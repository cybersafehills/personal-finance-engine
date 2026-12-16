import { useEffect } from "react";

import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

import { useOffline } from "./offline-context";

/**
 * Starts the first sync once the local database is open AND the Space is known. A sync reads the
 * Space's wallets, so on a first sign-in, when the Spaces still have to come from the server, starting
 * with the database alone failed and left "Couldn't sync" on Home. Must sit inside both providers.
 */
export function FirstSync() {
  const { available, syncNow } = useOffline();
  const spaceKnown = useActiveSpace().activeId !== null;
  useEffect(() => {
    if (available && spaceKnown) void syncNow();
  }, [available, spaceKnown, syncNow]);
  return null;
}
