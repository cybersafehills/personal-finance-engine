import type { Stack } from "expo-router";
import type { ComponentProps } from "react";

type ScreenOptions = Extract<ComponentProps<typeof Stack.Screen>["options"], { headerTitle?: unknown }>;
type OwnHeader = Pick<ScreenOptions, "headerTitle" | "headerLeft" | "headerRight" | "gestureEnabled">;

/**
 * The whole native header of a page that is drawn differently in Classic and Minimal (or
 * in steps). The navigator keeps every setting until it is set again, even when the element
 * that set it is gone: so each version of the page says all of them, and whatever it doesn't
 * use goes back to the phone's own title, back arrow and swipe. Without this, Minimal's
 * balance and back button stayed on top of the Classic page.
 */
export function pageHeader(own: OwnHeader = {}): OwnHeader {
  return { headerTitle: undefined, headerLeft: undefined, headerRight: undefined, gestureEnabled: undefined, ...own };
}
