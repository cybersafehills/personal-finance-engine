import { useSyncExternalStore } from "react";

import { billingVersion, subscribeBilling } from "./billing";

/** Re-renders when the store connects, loads prices or changes what it can offer. */
export const useBilling = (): number => useSyncExternalStore(subscribeBilling, billingVersion, () => 0);
