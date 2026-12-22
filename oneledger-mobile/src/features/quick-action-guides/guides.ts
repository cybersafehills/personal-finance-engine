import Constants from "expo-constants";
import { Platform } from "react-native";

/** The tutorials, with the first iOS version that has what each one shows. */
const FIRST_IOS = { shortcuts: 0, screens: 17, controls: 18 } as const;

export type QuickActionGuideKey = keyof typeof FIRST_IOS;

/** Those this phone and build can use, in order. None on Android, or in a build without the widgets. */
export function quickActionGuides(): QuickActionGuideKey[] {
  if (Platform.OS !== "ios" || Constants.expoConfig?.extra?.iosSystemActions !== true) return [];
  const version = Number.parseInt(String(Platform.Version), 10);
  return (Object.keys(FIRST_IOS) as QuickActionGuideKey[]).filter((key) => version >= FIRST_IOS[key]);
}
