import { receiveNativeAction } from "@/features/native-actions/routes";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const target = receiveNativeAction(path);
  // Only RootNavigator dispatches protected destinations, including warm links.
  return target === "/" || target === "/sign-in" || target === "/mfa" ? target : null;
}
