import { createContext } from "react";

/** Marks the welcome pages as seen, which moves a signed-out person on to sign-in. */
export const WelcomeContext = createContext<() => void>(() => {});
