import { supabase } from "@/api/supabase";
import { growthQueueStore as deviceStore } from "./storage";
import { buildGrowthEvent, setGrowthSink, type GrowthEnvelope } from "./analytics";
let generation = 0;
let work = Promise.resolve();
let timer: ReturnType<typeof setInterval> | undefined;

export function disconnectGrowthTelemetry() {
  generation++;
  if (timer) clearInterval(timer);
  timer = undefined;
  setGrowthSink(null);
}

/** Durable, bounded, account-scoped retry queue; withdrawal removes queued events. */
export async function connectGrowthTelemetry(userId: string, consent: boolean): Promise<() => void> {
  disconnectGrowthTelemetry();
  const mine = generation;
  const current = () => mine === generation;
  const stop = () => { if (current()) disconnectGrowthTelemetry(); };
  const key = `growth.events.${userId}`;
  await work.catch(() => {});
  if (!current()) return stop;
  let pending: GrowthEnvelope[] = [];
  if (!consent) { await deviceStore.remove(key); return stop; }
  try {
    const raw = await deviceStore.get(key);
    const rows: unknown = raw && raw.length < 50000 ? JSON.parse(raw) : [];
    if (Array.isArray(rows)) pending = rows.slice(-50).flatMap((e) => {
      if (!e || typeof e !== "object") return [];
      const event = buildGrowthEvent(e.event, e.props ?? {}, e.eventId);
      return event ? [event] : [];
    });
  } catch { /* corrupt queue is discarded */ }
  async function flush() {
    if (!current() || !supabase || !pending.length) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!current() || user?.id !== userId) return;
    const { error } = await supabase.rpc("record_growth_events", { p_events: pending, p_expected_user: userId });
    if (!error && current()) { pending = []; await deviceStore.remove(key); }
  }
  if (!current()) return stop;
  setGrowthSink((event) => {
    work = work.catch(() => {}).then(async () => {
      if (!current()) return;
      pending = [...pending.filter(e => e.eventId !== event.eventId), event].slice(-50);
      await deviceStore.set(key, JSON.stringify(pending));
      await flush();
    });
  });
  timer = setInterval(() => { work = work.catch(() => {}).then(flush); }, 30000);
  work = work.catch(() => {}).then(flush);
  return stop;
}
