import { AUTH_LOOK_BOOT } from "../../lib/auth-look";

/**
 * Put first inside an element with the "auth-scene" class: on a full page load
 * it sets that element's data-look from the device clock before the first
 * paint. React leaves it inert on the client (soft navigations are covered by
 * AuthLookSwitch, or by the reader of the clock beside it).
 */
export function AuthLookBoot() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: AUTH_LOOK_BOOT }}
    />
  );
}
