import { act, renderHook } from "@testing-library/react-native";
import { useState } from "react";
import { usePaymentDraft } from "../usePaymentDraft";
import { readDraft, writeDraft, type PaymentDraft } from "../draft";
const mockValues = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async (k: string) => mockValues.get(k) ?? null, set: async (k: string, v: string) => { mockValues.set(k, v); }, remove: async (k: string) => { mockValues.delete(k); } } }));
const empty: PaymentDraft = { receiver: "", name: "", amount: "", accountId: null, choice: null, request: null };

it("restores, autosaves edits and keeps a cleared draft deleted", async () => {
  jest.useFakeTimers(); mockValues.clear();
  try {
    await writeDraft("u1", "w1", { ...empty, receiver: "0781234567", amount: "5000" });
    const { result, unmount } = await renderHook(() => {
      const [value, setValue] = useState(empty);
      return { value, setValue, ...usePaymentDraft("u1", "w1", false, value, setValue) };
    });
    await act(async () => { await jest.advanceTimersByTimeAsync(0); });
    expect(result.current.value.receiver).toBe("0781234567");
    expect(result.current.notice).toContain("Unfinished payment restored");
    await act(async () => result.current.setValue({ ...result.current.value, amount: "7000" }));
    await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    expect((await readDraft("u1", "w1"))?.amount).toBe("7000");
    await act(async () => result.current.clear());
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
  expect((await readDraft("u1", "w1"))?.receiver).toBe("0781234567");
  await unmount();
});
