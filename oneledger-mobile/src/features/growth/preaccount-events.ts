import { growthQueueStore as deviceStore } from "./storage";
import { buildGrowthEvent, setGrowthSink, type GrowthEnvelope } from "./analytics";

const KEY = "growth.preaccount.events";
let writes = Promise.resolve();
let stopCurrent: (() => void) | undefined;

function parse(raw: string | null): GrowthEnvelope[] {
  try {
    const rows: unknown = raw && raw.length < 50000 ? JSON.parse(raw) : [];
    return Array.isArray(rows) ? rows.slice(-50).flatMap(e => {
      const event = e && typeof e === "object" ? buildGrowthEvent(e.event,e.props ?? {},e.eventId) : null;
      return event ? [event] : [];
    }) : [];
  } catch { return []; }
}

/** No fingerprint or server traffic before registration. Only explicit opt-in collects. */
export function connectPreaccountTelemetry(consent: boolean): () => void {
  stopCurrent?.();
  let active = true;
  const stop = () => { active = false; if (stopCurrent === stop) { setGrowthSink(null); stopCurrent=undefined; } };
  stopCurrent=stop;
  if (!consent) {
    setGrowthSink(null);
    writes=writes.catch(() => {}).then(() => deviceStore.remove(KEY));
    return stop;
  }
  setGrowthSink(event => {
    if (!active) return;
    writes=writes.catch(() => {}).then(async () => {
      const queue=parse(await deviceStore.get(KEY));
      await deviceStore.set(KEY,JSON.stringify([...queue.filter(e => e.eventId!==event.eventId),event].slice(-50)));
    });
  });
  return stop;
}

export async function transferPreaccountTelemetry(userId: string, consent: boolean) {
  stopCurrent?.();
  await writes.catch(() => {});
  if (consent) {
    const events=parse(await deviceStore.get(KEY));
    const target=`growth.events.${userId}`;
    const existing=parse(await deviceStore.get(target));
    await deviceStore.set(target,JSON.stringify([...existing,...events].slice(-50)));
  }
  await deviceStore.remove(KEY);
}

export async function clearPreaccountTelemetry() {
  stopCurrent?.();
  await writes.catch(() => {});
  await deviceStore.remove(KEY).catch(() => {});
}
