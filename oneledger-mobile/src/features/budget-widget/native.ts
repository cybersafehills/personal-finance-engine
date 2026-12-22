import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import type { WidgetSnapshot } from "./snapshot";

/** modules/oneledger-widget: one small file iOS lets the app share with its budget widget. */
type NativeWidget = { available(): boolean; read(): string | null; write(json: string): void; clear(): void };

let module: NativeWidget | null | undefined;
function native(): NativeWidget | null {
  if (module === undefined) module = Platform.OS === "ios" ? requireOptionalNativeModule<NativeWidget>("OneLedgerWidget") : null;
  return module;
}

/** The person and Space whose figures may be written now. Null after sign-out, so a late answer is dropped. */
let open: string | null = null;

/** Home Screen widgets of this kind need iOS 17 and a build that contains the widget. */
export function widgetAvailable(): boolean {
  try {
    return Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 17 && native()?.available() === true;
  } catch {
    return false;
  }
}

function savedScope(): string | null {
  try {
    const saved: unknown = JSON.parse(native()?.read() ?? "null");
    return saved && typeof saved === "object" && "scope" in saved && typeof saved.scope === "string" ? saved.scope : null;
  } catch {
    return null;
  }
}

function write(scope: string, snapshot: WidgetSnapshot): void {
  try { native()?.write(JSON.stringify({ scope, ...snapshot })); } catch { /* The widget keeps its last figure and says when it is from. */ }
}

/** Lets this scope write. Anything another person or Space left behind goes at once. */
export function openWidget(scope: string): void {
  open = scope;
  if (savedScope() !== scope) write(scope, { state: "waiting" });
}

export function writeWidget(scope: string, snapshot: WidgetSnapshot): void {
  if (open === scope) write(scope, snapshot);
}

/** Removes the figures from the phone: turned off, signed out, or another Space. */
export function closeWidget(): void {
  open = null;
  try { native()?.clear(); } catch { /* Nothing to remove. */ }
}

/** Clears figures that belong to a different person or Space than the one now open. */
export function closeWidgetUnless(scope: string): void {
  if (savedScope() !== scope) closeWidget();
}

export function resetWidgetForTests(): void {
  module = undefined;
  open = null;
}
