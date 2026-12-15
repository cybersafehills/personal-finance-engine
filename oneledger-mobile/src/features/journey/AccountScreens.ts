import { createContext } from "react";

/**
 * Whether sign-up and the code screen exist yet. On a first run only the welcome does:
 * registered beside it, the router opens sign-in instead. The journey asks for them when
 * the questions are done, then opens one over itself.
 */
export const AccountScreens = createContext<{ open: boolean; ask(): void }>({ open: true, ask: () => {} });
