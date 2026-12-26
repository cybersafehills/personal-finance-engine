// A minimal stand-in for expo-router in screen tests. Screens use `router`
// for navigation, `useLocalSearchParams` for route params and `useFocusEffect`
// (via useQuery) to load when shown. Tests set params with setParams() and
// assert navigation on the exported `router` mocks.

import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { Text } from "react-native";

export const router = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  /** True unless a test opens the screen from a link, with nothing behind it. */
  canGoBack: jest.fn(() => true),
  dismissTo: jest.fn(),
  /** Go to a route (a tab, say) rather than stacking another copy of it. */
  navigate: jest.fn(),
  /** Update the CURRENT route's params; `undefined` removes one. (Distinct from the setParams() helper below, which sets what useLocalSearchParams returns.) */
  setParams: jest.fn(),
};

/**
 * What the page's native header holds right now. Like the real navigator, each
 * `Stack.Screen` is laid over what was there before: a setting stays until something
 * sets it again, even once the element that set it is gone.
 */
export let headerOptions: Record<string, unknown> = {};

let params: Record<string, string> = {};
export function setParams(next: Record<string, string>) {
  params = next;
}
export function resetRouterMock() {
  params = {};
  headerOptions = {};
  router.push.mockReset();
  router.replace.mockReset();
  router.back.mockReset();
  router.canGoBack.mockReset().mockReturnValue(true);
  router.dismissTo.mockReset();
  router.navigate.mockReset();
  router.setParams.mockReset();
}

export function useLocalSearchParams() {
  return params;
}

/** Shows where a page would send the person, so a test can assert it. */
export function Redirect({ href }: { href: string }) {
  return <Text>{`Redirect to ${href}`}</Text>;
}

/**
 * Runs the effect when the screen mounts and whenever the callback changes,
 * like expo-router (callers must memoise it with useCallback).
 */
export function useFocusEffect(effect: () => void | (() => void)) {
  useEffect(effect, [effect]);
}

/**
 * Stand-in for the navigator's Stack. `Stack.Screen options={{ title }}` is how a
 * screen sets its native header title; the mock renders the title as text so tests
 * can still assert which screen they are on.
 */
export const Stack = {
  Screen({ options }: { options?: { title?: string; headerRight?: () => ReactNode }; children?: ReactNode }) {
    useLayoutEffect(() => { headerOptions = { ...headerOptions, ...options }; }, [options]);
    return <>{options?.title ? <Text accessibilityRole="header">{options.title}</Text> : null}{options?.headerRight?.()}</>;
  },
};

/** Screen fixtures render an active route unless a test supplies its own focus state. */
export function useIsFocused() { return true; }
