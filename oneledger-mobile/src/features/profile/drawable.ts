import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/** modules/oneledger-emoji: asks the phone's own fonts. */
type NativeEmoji = { canDraw(emoji: string): boolean };

/** Android 11 came after the newest emoji in the catalogue (12.1), so it is never asked. */
const ALL_DRAWN_SINCE = 30;

let native: NativeEmoji | null | undefined;
const known = new Map<string, boolean>();

/**
 * Whether this phone draws a sticker as one picture. Older Android phones show an empty box,
 * or a person and an object side by side. The answer comes from the phone's fonts and not
 * its version, because makers ship their own and Android 10 gained emoji in an update.
 * Only what is shown may depend on this: the stored sticker stays valid on every phone.
 */
export function canDrawSticker(glyph: string): boolean {
  if (Platform.OS !== "android" || Number(Platform.Version) >= ALL_DRAWN_SINCE) return true;
  let drawn = known.get(glyph);
  if (drawn === undefined) {
    try {
      if (native === undefined) native = requireOptionalNativeModule<NativeEmoji>("OneLedgerEmoji");
      drawn = native?.canDraw(glyph) ?? true;
    } catch {
      drawn = true;
    }
    known.set(glyph, drawn);
  }
  return drawn;
}

export function resetDrawableForTests() {
  native = undefined;
  known.clear();
}
