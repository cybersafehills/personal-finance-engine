import type { SupabaseClient } from "@supabase/supabase-js";

// Live updates: the server announces each change to the user's data and the
// app loads it again at once, instead of waiting for the next timer. Row Level
// Security decides which rows reach this phone; the workspace filter only
// avoids sending events for other Spaces.
//
// Which tables stream is decided in the database (the supabase_realtime
// publication, migration 20260828000000). Keep this list in step with the web's
// LiveDataSync and with that publication.

export const LIVE_TABLES = [
  "transactions",
  "accounts",
  "transaction_splits",
  "transfer_links",
  "budgets",
  "budget_allocations",
  "budget_category_mappings",
  "financial_goals",
  "goal_contributions",
] as const;

/** Burst of changes (one message touches several rows) becomes one reload. */
export const DEBOUNCE_MS = 300;
/** While the live connection is down, check this often instead: the only way new money shows without it. */
export const FALLBACK_POLL_MS = 60_000;

export type LiveStatus = "connecting" | "live" | "reconnecting";

export type LiveClient = Pick<SupabaseClient, "channel" | "removeChannel" | "auth" | "realtime">;

export type LiveOptions = {
  client: LiveClient;
  workspaceId: string;
  /** Load the data again: the server announced a "change", or it is only a "check" for one that was missed. */
  onChange: (why: "change" | "check") => void;
  onStatus?: (status: LiveStatus) => void;
};

/** Starts listening. Returns a function that stops everything it started. */
export function startLiveUpdates({ client, workspaceId, onChange, onStatus }: LiveOptions): () => void {
  let stopped = false;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let fallback: ReturnType<typeof setInterval> | null = null;

  let announced = false;
  const reload = (why: "change" | "check") => {
    if (stopped) return;
    if (why === "change") announced = true;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      const because = announced ? "change" : "check";
      announced = false;
      if (!stopped) onChange(because);
    }, DEBOUNCE_MS);
  };
  const changed = () => reload("change");

  const channel = client.channel(`live:${workspaceId}`);
  for (const table of LIVE_TABLES) {
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` },
      changed,
    );
  }

  // The socket authorizes with the session token it was last given. Wait for
  // the stored session first, and pass on every refreshed token: a stale token
  // does not fail loudly, the channel just stops delivering.
  const { data: auth } = client.auth.onAuthStateChange((_event, session) => {
    if (session?.access_token) client.realtime.setAuth(session.access_token);
  });

  void client.auth.getSession().then(({ data }) => {
    if (stopped) return;
    if (data.session) client.realtime.setAuth(data.session.access_token);
    channel.subscribe((status) => {
      if (stopped) return;
      if (status === "SUBSCRIBED") {
        if (fallback) clearInterval(fallback);
        fallback = null;
        onStatus?.("live");
        // Anything that changed while connecting was not announced.
        reload("check");
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        onStatus?.("reconnecting");
        if (!fallback) fallback = setInterval(() => onChange("check"), FALLBACK_POLL_MS);
      }
    });
  });
  onStatus?.("connecting");

  return () => {
    stopped = true;
    if (debounce) clearTimeout(debounce);
    if (fallback) clearInterval(fallback);
    auth.subscription.unsubscribe();
    void client.removeChannel(channel);
  };
}
