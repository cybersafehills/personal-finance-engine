import { deviceStore } from "@/lib/device-store";
import { getMessages } from "@/i18n/messages";

// Dial codes the person made and saved (airtime, data bundles, a bill code…). They live on
// this phone only: OneLedger never sees what is dialled, and a saved code is just text
// that fills the number box. Dialling still needs the person's own tap and the phone's
// own confirmation.

export type SavedCode = { id: string; name: string; code: string };

const KEY = "ol.saved-codes.v1";
const MAX_SAVED = 30;
/** The longest code taken: phone dialers stop well before this. */
export const MAX_CODE_LENGTH = 64;

/** A code starts with * or # and holds only digits, * and #. */
export function isDialCode(text: string): boolean {
  const t = text.replace(/\s/g, "");
  return t.length >= 2 && t.length <= MAX_CODE_LENGTH && /^[*#][0-9*#]*$/.test(t) && /\d/.test(t);
}

/** Dial codes end with #; one that doesn't isn't finished yet. */
export const isCompleteCode = (text: string): boolean => isDialCode(text) && text.replace(/\s/g, "").endsWith("#");

/** The link that hands the code to the phone's dialer: # must be written as %23. */
export function telHrefForCode(code: string): string {
  return `tel:${code.replace(/\s/g, "").replace(/#/g, "%23")}`;
}

function parse(raw: string | null): SavedCode[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is SavedCode => !!v && typeof v === "object" && typeof (v as SavedCode).id === "string" && typeof (v as SavedCode).name === "string" && isDialCode((v as SavedCode).code ?? ""));
  } catch {
    return [];
  }
}

export async function loadSavedCodes(): Promise<SavedCode[]> {
  try {
    return parse(await deviceStore.get(KEY));
  } catch {
    return [];
  }
}

/** Saves a code under a name. The same code saved again just takes the new name. */
export async function saveCode(name: string, code: string): Promise<{ ok: true; codes: SavedCode[] } | { ok: false; message: string }> {
  const clean = code.replace(/\s/g, "");
  const label = name.trim();
  if (!label) return { ok: false, message: getMessages().pay.savedCodes.needName };
  if (!isCompleteCode(clean)) return { ok: false, message: getMessages().pay.savedCodes.needCode };
  const existing = await loadSavedCodes();
  const others = existing.filter((c) => c.code !== clean);
  if (others.length >= MAX_SAVED) return { ok: false, message: getMessages().pay.savedCodes.full };
  const kept = existing.find((c) => c.code === clean);
  const next = [{ id: kept?.id ?? `code-${Date.now().toString(36)}`, name: label.slice(0, 40), code: clean }, ...others];
  try {
    await deviceStore.set(KEY, JSON.stringify(next));
  } catch {
    return { ok: false, message: getMessages().pay.savedCodes.failed };
  }
  return { ok: true, codes: next };
}

export async function removeCode(id: string): Promise<SavedCode[]> {
  const next = (await loadSavedCodes()).filter((c) => c.id !== id);
  try {
    await deviceStore.set(KEY, JSON.stringify(next));
  } catch {
    // Kept as it was.
  }
  return next;
}

/** Sign-out: saved codes belong to the person who made them, not to the phone. */
export async function clearSavedCodes(): Promise<void> {
  try {
    await deviceStore.remove(KEY);
  } catch {
    // Nothing to clear.
  }
}
