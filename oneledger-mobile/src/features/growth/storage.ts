import { createChunkedStorage } from "@/lib/chunked-storage";
import { deviceStore } from "@/lib/device-store";

// Reuse the session storage adapter for bounded queues larger than a Keychain entry.
// Read old unchunked growth values once; writes migrate them without touching auth keys.
const chunks = createChunkedStorage(deviceStore);
export const growthQueueStore = {
  async get(key:string) { return await chunks.getItem(key) ?? await deviceStore.get(key); },
  async set(key:string,value:string) { await chunks.setItem(key,value); await deviceStore.remove(key); },
  async remove(key:string) { await chunks.removeItem(key); await deviceStore.remove(key); },
};
