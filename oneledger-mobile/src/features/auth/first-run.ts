import { Platform } from "react-native";

// An iPhone keeps the Keychain when an app is deleted, so a reinstalled app would find the last
// person's session and open their account. Ordinary app storage does go with the app, and that is
// how a first run after a reinstall is told apart from an update.
//
// An update must never sign anyone out, so a first run needs proof: working storage with nothing in
// it (build 3 saves the look at every launch, and builds since 18 November make the offline
// database at sign-in). On top of that, ./stored-session clears a session only when the Keychain
// still holds the key of that person's offline database, whose file is gone: an update never
// removes the file. Any doubt or error means "an existing install".

const MARKER = "ol.install.v1";

type Kv = { getItemSync(key: string): string | null; setItemSync(key: string, value: string): void; getAllKeysSync(): string[] };

/* eslint-disable @typescript-eslint/no-require-imports -- loaded here so that a failure is "an existing install" */
const store = (): Kv => (require("expo-sqlite/kv-store") as { default: Kv }).default;

function hasOfflineDatabase(): boolean {
  const { defaultDatabaseDirectory } = require("expo-sqlite") as { defaultDatabaseDirectory: string };
  const { Directory } = require("expo-file-system") as typeof import("expo-file-system");
  const folder = new Directory(defaultDatabaseDirectory.startsWith("file:") ? defaultDatabaseDirectory : `file://${defaultDatabaseDirectory}`);
  return folder.exists && folder.list().some((entry) => /^ol-.*\.db$/.test(entry.name));
}
/* eslint-enable @typescript-eslint/no-require-imports */

/** Call before anything else writes to app storage. */
export function detectFirstRun(): boolean {
  if (Platform.OS !== "ios") return false;
  try {
    const kv = store();
    const marker = kv.getItemSync(MARKER);
    // "clearing": an earlier first run stopped before the leftover was gone.
    if (marker !== null) return marker === "clearing";
    const first = kv.getAllKeysSync().length === 0 && !hasOfflineDatabase();
    kv.setItemSync(MARKER, first ? "clearing" : "done");
    return first && kv.getItemSync(MARKER) === "clearing";
  } catch {
    return false;
  }
}

export function finishFirstRun(): void {
  try {
    store().setItemSync(MARKER, "done");
  } catch {
    // The same store took a write a moment ago, so this is not expected. The next launch would clear again.
  }
}
