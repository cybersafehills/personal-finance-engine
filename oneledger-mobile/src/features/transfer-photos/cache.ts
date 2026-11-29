// Shared photos are held in memory only - never written to SQLite, files or the
// offline cache - and belong to one signed-in account. Dependency-free so
// sign-out can clear it.

const MAX_PHOTOS = 20;
let owner: string | null = null;
const photos = new Map<string, string>();

export function clearSenderPhotos(): void {
  owner = null;
  photos.clear();
}

/** Switching accounts empties the cache before anything is read or written. */
function claim(userId: string): void {
  if (owner !== userId) {
    photos.clear();
    owner = userId;
  }
}

export function heldVersions(userId: string): string[] {
  claim(userId);
  return [...photos.keys()];
}

export function rememberPhoto(userId: string, version: string, uri: string): void {
  claim(userId);
  photos.delete(version);
  photos.set(version, uri);
  while (photos.size > MAX_PHOTOS) photos.delete(photos.keys().next().value as string);
}

export function readPhoto(userId: string, version: string): string | null {
  return owner === userId ? (photos.get(version) ?? null) : null;
}
