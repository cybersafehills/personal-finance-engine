import { DEBOUNCE_MS, FALLBACK_POLL_MS, LIVE_TABLES, startLiveUpdates, type LiveClient } from "../live-updates";

type Handler = () => void;

function fakeClient() {
  const handlers: { filter: { table: string; filter: string }; run: Handler }[] = [];
  let onStatus: (status: string) => void = () => {};
  type FakeChannel = { on: jest.Mock; subscribe: jest.Mock };
  const channel: FakeChannel = {
    on: jest.fn(),
    subscribe: jest.fn(),
  };
  channel.on.mockImplementation((_type: string, filter: { table: string; filter: string }, run: Handler) => {
    handlers.push({ filter, run });
    return channel;
  });
  channel.subscribe.mockImplementation((cb: (status: string) => void) => {
    onStatus = cb;
    return channel;
  });
  const unsubscribe = jest.fn();
  const authListeners: ((event: string, session: { access_token: string } | null) => void)[] = [];
  const client = {
    channel: jest.fn(() => channel),
    removeChannel: jest.fn(async () => "ok"),
    auth: {
      getSession: jest.fn(async () => ({ data: { session: { access_token: "token-1" } } })),
      onAuthStateChange: jest.fn((cb) => {
        authListeners.push(cb);
        return { data: { subscription: { unsubscribe } } };
      }),
    },
    realtime: { setAuth: jest.fn() },
  };
  return {
    client: client as unknown as LiveClient,
    raw: client,
    channel,
    handlers,
    unsubscribe,
    status: (s: string) => onStatus(s),
    refreshToken: (token: string) => authListeners.forEach((cb) => cb("TOKEN_REFRESHED", { access_token: token })),
  };
}

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("startLiveUpdates", () => {
  it("listens to every live table, limited to the active Space", async () => {
    const f = fakeClient();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange: jest.fn() });
    expect(f.raw.channel).toHaveBeenCalledWith("live:w1");
    expect(f.handlers.map((h) => h.filter.table)).toEqual([...LIVE_TABLES]);
    expect(new Set(f.handlers.map((h) => h.filter.filter))).toEqual(new Set(["workspace_id=eq.w1"]));
  });

  it("authorizes the socket with the stored session before subscribing", async () => {
    const f = fakeClient();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange: jest.fn() });
    expect(f.channel.subscribe).not.toHaveBeenCalled();
    await flush();
    expect(f.raw.realtime.setAuth).toHaveBeenCalledWith("token-1");
    expect(f.channel.subscribe).toHaveBeenCalledTimes(1);
  });

  it("passes on refreshed tokens", async () => {
    const f = fakeClient();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange: jest.fn() });
    f.refreshToken("token-2");
    expect(f.raw.realtime.setAuth).toHaveBeenCalledWith("token-2");
  });

  it("turns a burst of changes into one reload", async () => {
    const f = fakeClient();
    const onChange = jest.fn();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange });
    await flush();
    f.handlers[0].run();
    f.handlers[1].run();
    f.handlers[0].run();
    expect(onChange).not.toHaveBeenCalled();
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("change");
  });

  it("catches up once connected, for changes announced before it was ready", async () => {
    const f = fakeClient();
    const onChange = jest.fn();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange });
    await flush();
    f.status("SUBSCRIBED");
    jest.advanceTimersByTime(DEBOUNCE_MS);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("reports its state and falls back to polling while the connection is down", async () => {
    const f = fakeClient();
    const onChange = jest.fn();
    const onStatus = jest.fn();
    startLiveUpdates({ client: f.client, workspaceId: "w1", onChange, onStatus });
    await flush();
    f.status("CHANNEL_ERROR");
    expect(onStatus).toHaveBeenLastCalledWith("reconnecting");
    jest.advanceTimersByTime(FALLBACK_POLL_MS * 2);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalledWith("change");

    f.status("SUBSCRIBED");
    expect(onStatus).toHaveBeenLastCalledWith("live");
    onChange.mockClear();
    jest.advanceTimersByTime(DEBOUNCE_MS); // the catch-up
    expect(onChange).toHaveBeenCalledTimes(1);
    onChange.mockClear();
    jest.advanceTimersByTime(FALLBACK_POLL_MS * 2); // polling has stopped
    expect(onChange).not.toHaveBeenCalled();
  });

  it("stops everything it started", async () => {
    const f = fakeClient();
    const onChange = jest.fn();
    const stop = startLiveUpdates({ client: f.client, workspaceId: "w1", onChange });
    await flush();
    f.status("CLOSED");
    f.handlers[0].run();
    stop();
    jest.advanceTimersByTime(FALLBACK_POLL_MS * 3);
    expect(onChange).not.toHaveBeenCalled();
    expect(f.raw.removeChannel).toHaveBeenCalledWith(f.channel);
    expect(f.unsubscribe).toHaveBeenCalled();
  });

  it("does not subscribe when stopped before the session is read", async () => {
    const f = fakeClient();
    const stop = startLiveUpdates({ client: f.client, workspaceId: "w1", onChange: jest.fn() });
    stop();
    await flush();
    expect(f.channel.subscribe).not.toHaveBeenCalled();
  });
});
