import type { ReactNode } from "react";

import { useSession } from "@/features/auth/SessionProvider";
import { PrivacyProvider } from "./PrivacyProvider";

/** Remembers the hide-amounts choice for each signed-in person on this phone. */
export function SessionPrivacyProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  return <PrivacyProvider userId={session?.user.id ?? null}>{children}</PrivacyProvider>;
}
