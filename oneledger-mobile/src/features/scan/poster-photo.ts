import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export type PosterPhoto = { uri: string; width: number; height: number };
type Size = { width: number; height: number };

/**
 * The centred part of a photo that a "cover" viewfinder of this shape shows.
 * iOS already returns that part; Android returns the whole sensor frame, so
 * text the person never saw could be read as a second merchant code.
 */
export function visibleArea(photo: Size, view: Size) {
  const scale = Math.min(photo.width / view.width, photo.height / view.height);
  if (!Number.isFinite(scale) || scale <= 0) return { originX: 0, originY: 0, ...photo };
  const width = Math.min(photo.width, Math.round(view.width * scale));
  const height = Math.min(photo.height, Math.round(view.height * scale));
  return { originX: Math.floor((photo.width - width) / 2), originY: Math.floor((photo.height - height) / 2), width, height };
}

function discard(uri: string) {
  try {
    new File(uri).delete();
  } catch {
    // Already gone, or left to the OS-managed cache.
  }
}

/**
 * Crops the capture to what the viewfinder showed. `readUri` is a temporary
 * file the recognizer deletes; `photo` is a small in-memory copy for checking
 * the digits by eye, gone when the screen is. If cropping fails the original
 * is read as it is.
 */
export async function preparePosterPhoto(uri: string, view: Size): Promise<{ readUri: string; photo: PosterPhoto | null }> {
  let readUri: string | null = null;
  try {
    const full = await ImageManipulator.manipulate(uri).renderAsync();
    const visible = await ImageManipulator.manipulate(full).crop(visibleArea(full, view)).renderAsync();
    readUri = (await visible.saveAsync({ format: SaveFormat.JPEG, compress: 1 })).uri;
    const small = await ImageManipulator.manipulate(visible).resize({ width: Math.min(1200, visible.width) }).renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    discard(saved.uri);
    discard(uri);
    return {
      readUri,
      photo: saved.base64 ? { uri: `data:image/jpeg;base64,${saved.base64}`, width: saved.width, height: saved.height } : null,
    };
  } catch {
    if (readUri) discard(readUri);
    return { readUri: uri, photo: null };
  }
}
