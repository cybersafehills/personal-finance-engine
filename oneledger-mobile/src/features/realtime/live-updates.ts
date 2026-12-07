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
/** While the live connection is down, load again this often instead. */
export const FALLBACK_POLL_MS = 15_000;

export type LiveStatus = "connecting" | "live" | "reconnecting";

export type LiveClient = Pick<SupabaseClient, "channel" | "removeChannel" | "auth" | "realtime">;

export type LiveOptions = {
  client: LiveClient;
  workspaceId: string;
  /** The data may have changed: load it again. */
  onChange: () => void;
  onStatus?: (status: LiveStatus) => void;
};

/** Starts listening. Returns a function that stops everything it started. */
export function startLiveUpdates({ client, workspaceId, onChange, onStatus }: LiveOptions): () => void {
  let stopped = false;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let fallback: ReturnType<typeof setInterval> | null = null;

  const changed = () => {
    if (stopped) return;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      if (!stopped) onChange();
    }, DEBOUNCE_MS);
  };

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
        changed();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        onStatus?.("reconnecting");
        if (!fallback) fallback = setInterval(() => onChange(), FALLBACK_POLL_MS);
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
