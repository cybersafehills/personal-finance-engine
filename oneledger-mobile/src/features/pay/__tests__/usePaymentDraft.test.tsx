import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { StrictMode, useState, type ReactNode } from "react";
import { usePaymentDraft } from "../usePaymentDraft";
import { readDraft, writeDraft, type PaymentDraft } from "../draft";
const mockValues = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async (k: string) => mockValues.get(k) ?? null, set: async (k: string, v: string) => { mockValues.set(k, v); }, remove: async (k: string) => { mockValues.delete(k); } } }));
const empty: PaymentDraft = { receiver: "", name: "", amount: "", accountId: null, choice: null, request: null };

it("restores once, consumes the saved copy and does not autosave the recovered draft", async () => {
  jest.useFakeTimers(); mockValues.clear();
  try {
    await writeDraft("u1", "w1", { ...empty, receiver: "0781234567", amount: "5000" });
    const { result, unmount } = await renderHook(() => {
      const [value, setValue] = useState(empty);
      return { value, setValue, ...usePaymentDraft("u1", "w1", false, value, setValue) };
    });
    await act(async () => { await jest.advanceTimersByTimeAsync(0); });
    expect(result.current.value.receiver).toBe("0781234567");
    expect(result.current.notice).toBeNull();
    expect(result.current.restored).toBe(true);
    expect(await readDraft("u1", "w1")).toBeNull();
    await act(async () => result.current.setValue({ ...result.current.value, amount: "7000" }));
    await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    expect(result.current.value.amount).toBe("7000");
    expect(await readDraft("u1", "w1")).toBeNull();
    await act(async () => result.current.clear());
    expect(result.current.restored).toBe(false);
    await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    expect(await readDraft("u1", "w1")).toBeNull();
    await unmount();
  } finally { jest.useRealTimers(); }
});

it("does not carry another Space's form into a Space with no draft", async () => {
  mockValues.clear();
  await writeDraft("u1", "w1", { ...empty, receiver: "0781234567" });
  let space = "w1";
  const { result, rerender, unmount } = await renderHook(() => {
    const [value, setValue] = useState(empty);
    return { value, ...usePaymentDraft("u1", space, false, value, setValue) };
  });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(result.current.value.receiver).toBe("0781234567");
  space = "w2";
  await rerender({});
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(result.current.value.receiver).toBe("");
  expect(await readDraft("u1", "w1")).toBeNull();
  await unmount();
});

it("flushes a fresh unfinished draft on a quick back tap, then restores it for only one visit", async () => {
  mockValues.clear();
  const mount = () => renderHook(() => {
    const [value, setValue] = useState(empty);
    return { value, setValue, ...usePaymentDraft("new-user", "space", false, value, setValue) };
  });
  const first = await mount();
  await act(async () => { await Promise.resolve(); });
  await act(async () => first.result.current.setValue({ ...empty, receiver: "0781234567", amount: "50000" }));
  await first.unmount();
  expect((await readDraft("new-user", "space"))?.amount).toBe("50000");
  const second = await mount();
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(second.result.current.restored).toBe(true);
  expect(second.result.current.value.amount).toBe("50000");
  await second.unmount();
  const third = await mount();
  await act(async () => { await Promise.resolve(); });
  expect(third.result.current.value.receiver).toBe("");
  expect(third.result.current.restored).toBe(false);
  await third.unmount();
});

it("preserves the request key while preparing a recovered draft but discards it on leaving", async () => {
  mockValues.clear();
  await writeDraft("u", "s", { ...empty, receiver: "0781234567", amount: "1500" });
  const hook = await renderHook(() => {
    const [value, setValue] = useState(empty);
    return { value, ...usePaymentDraft("u", "s", false, value, setValue) };
  });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const request = { fingerprint: "payment", key: "11111111-1111-4111-8111-111111111111" };
  await act(async () => hook.result.current.persist(request));
  expect((await readDraft("u", "s"))?.request).toEqual(request);
  await hook.unmount();
  expect(await readDraft("u", "s")).toBeNull();
});

it("flushes the previous Space's latest fresh edit without copying it into the next Space", async () => {
  mockValues.clear();
  let space = "first";
  const hook = await renderHook(() => {
    const [value, setValue] = useState(empty);
    return { value, setValue, ...usePaymentDraft("scope-user", space, false, value, setValue) };
  });
  await act(async () => { await Promise.resolve(); });
  await act(async () => hook.result.current.setValue({ ...empty, receiver: "0781234567", amount: "1500" }));
  space = "second";
  await hook.rerender({});
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect((await readDraft("scope-user", "first"))?.amount).toBe("1500");
  expect(hook.result.current.value.receiver).toBe("");
  expect(await readDraft("scope-user", "second")).toBeNull();
  await hook.unmount();
});

it("does not consume a recovery copy during StrictMode's abandoned effect replay", async () => {
  mockValues.clear();
  await writeDraft("strict-user", "s", { ...empty, receiver: "0781234567", amount: "1500" });
  const hook = await renderHook(() => {
    const [value, setValue] = useState(empty);
    return { value, ...usePaymentDraft("strict-user", "s", false, value, setValue) };
  }, { wrapper: ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode> });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(hook.result.current.value.amount).toBe("1500");
  expect(hook.result.current.restored).toBe(true);
  await hook.unmount();
  expect(await readDraft("strict-user", "s")).toBeNull();
});

describe("leaving the app without paying", () => {
  let emit: (state: AppStateStatus) => void;
  let spy: jest.SpyInstance;
  beforeEach(() => {
    mockValues.clear();
    const listeners = new Set<(s: AppStateStatus) => void>();
    spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, cb) => {
      listeners.add(cb as never);
      return { remove: () => void listeners.delete(cb as never) } as never;
    });
    emit = (state) => [...listeners].forEach((l) => l(state));
  });
  afterEach(() => spy.mockRestore());
  const leaveAndReturn = async () => { for (const s of ["inactive", "background", "active"] as const) await act(async () => emit(s)); };
  const open = async (busy = () => false) => {
    const expire = jest.fn();
    const hook = await renderHook(() => {
      const [value, setValue] = useState(empty);
      return { value, setValue, ...usePaymentDraft("leaver", "s", false, value, setValue, { busy, expire: () => { expire(); setValue(empty); } }) };
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return { hook, expire };
  };

  it("keeps the number for one return, then goes back to asking who to pay", async () => {
    const { hook, expire } = await open();
    await act(async () => hook.result.current.setValue({ ...empty, receiver: "0781234567" }));
    await leaveAndReturn();
    expect(hook.result.current.value.receiver).toBe("0781234567");
    await leaveAndReturn();
    expect(expire).toHaveBeenCalledTimes(1);
    expect(hook.result.current.value.receiver).toBe("");
    expect(await readDraft("leaver", "s")).toBeNull();
    await hook.unmount();
  });

  it("follows the same rule when the phone closed the app in between", async () => {
    await writeDraft("leaver", "s", { ...empty, receiver: "0781234567" });
    const { hook, expire } = await open();
    expect(hook.result.current.value.receiver).toBe("0781234567");
    await leaveAndReturn();
    expect(expire).toHaveBeenCalledTimes(1);
    await hook.unmount();
  });

  it("gives another number its own return", async () => {
    const { hook, expire } = await open();
    await act(async () => hook.result.current.setValue({ ...empty, receiver: "0781234567" }));
    await leaveAndReturn();
    await act(async () => hook.result.current.setValue({ ...empty, receiver: "0787654321" }));
    await leaveAndReturn();
    expect(expire).not.toHaveBeenCalled();
    expect(hook.result.current.value.receiver).toBe("0787654321");
    await hook.unmount();
  });

  it("doesn't count Face ID or Control Centre, or a payment being handed over", async () => {
    let busy = false;
    const { hook, expire } = await open(() => busy);
    await act(async () => hook.result.current.setValue({ ...empty, receiver: "0781234567" }));
    for (let i = 0; i < 3; i++) for (const s of ["inactive", "active"] as const) await act(async () => emit(s));
    busy = true;
    await leaveAndReturn();
    await leaveAndReturn();
    expect(expire).not.toHaveBeenCalled();
    expect(hook.result.current.value.receiver).toBe("0781234567");
    await hook.unmount();
  });
});
