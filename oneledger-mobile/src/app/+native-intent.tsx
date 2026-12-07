import { receiveNativeAction } from "@/features/native-actions/routes";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return receiveNativeAction(path);
}
