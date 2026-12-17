// Day or night for the signed-out screens (sign-in, sign-up, verification, reset,
// two-step). The same rule as the phone app's welcome journey
// (oneledger-mobile/src/features/journey/look.ts): the device's own clock
// decides, Day from 06:00 to 17:59, Night from 18:00 to 05:59.

export type AuthLook = "night" | "day";

/** The look the clock gives at `date`, in the device's local time. */
export function lookAt(date: Date): AuthLook {
  const hour = date.getHours();
  return hour >= 6 && hour < 18 ? "day" : "night";
}

/**
 * Runs inline as the scene's first child, before the page is shown, so the
 * first paint already has the right sky (the server cannot know the reader's
 * local time). Same rule as lookAt.
 */
export const AUTH_LOOK_BOOT =
  "(function(){var s=document.currentScript&&document.currentScript.parentElement;if(!s)return;var h=new Date().getHours();s.setAttribute('data-look',h>=6&&h<18?'day':'night');})();";
