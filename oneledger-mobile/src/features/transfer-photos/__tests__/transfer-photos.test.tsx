import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";

import { TransactionItem } from "@/features/transactions/TransactionItem";
import type { TransactionRow } from "@/features/transactions/queries";
import { clearSenderPhotos, heldVersions, readPhoto, rememberPhoto } from "@/features/transfer-photos/cache";
import { requestTokenFromLink } from "@/features/transfer-photos/link";
import { fetchSenderSlots, OFF_RETRY_MS, readReply, resetSenderPhotosBackoff } from "@/features/transfer-photos/service";
import { stickerById } from "@/features/profile/stickers";
import { contactAvatarFor } from "@/features/profile/ContactAvatar";
import { candidateIds, useSenderSlots } from "@/features/transfer-photos/useSenderSlots";

// The host image views on screen (the avatar is hidden from accessibility queries).
const images = () => screen.container.queryAll((node) => node.type === "Image");

const mockPost = jest.fn();
const mockProfile = jest.fn();
const mockSpace = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/bearer", () => ({ bearerPost: (...a: unknown[]) => mockPost(...a) }));
jest.mock("@/features/profile/ProfileProvider", () => ({ useProfile: () => mockProfile() }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace() }));

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const V = "a".repeat(32);
const reply = (id = ID(1), sender: unknown = { name: "Sam Synthetic", photo: V }, photos: unknown = { [V]: "/9j/QUJD" }) => ({
  kind: "response",
  status: 200,
  body: { ok: true, items: [{ transactionId: id, sender }], photos },
});
const row = (n: number, over: Partial<TransactionRow> = {}) => ({ id: ID(n), direction: "in", ...over }) as TransactionRow;

beforeEach(() => {
  clearSenderPhotos();
  resetSenderPhotosBackoff();
  mockPost.mockReset();
  mockProfile.mockReturnValue({ profile: { id: "viewer-1" } });
  mockSpace.mockReturnValue({ activeId: "space-1" });
});

describe("request links", () => {
  const token = "f".repeat(64);
  it("accepts only our own /r/<token> links", () => {
    expect(requestTokenFromLink(` https://app.example.test/r/${token} `, "https://app.example.test/")).toBe(token);
    for (const bad of [
      `https://app.example.test.evil.example/r/${token}`,
      `https://evil.example/r/${token}`,
      `http://app.example.test/r/${token}`,
      `https://app.example.test/r/${token}?avatar=x`,
      `https://app.example.test/r/${token}/x`,
      token,
    ]) expect(requestTokenFromLink(bad, "https://app.example.test")).toBeNull();
    expect(requestTokenFromLink(`https://app.example.test/r/${token}`, "")).toBeNull();
  });
});

describe("the photo cache", () => {
  it("never serves one account's photo to another and empties on sign-out", () => {
    rememberPhoto("a", V, "data:image/jpeg;base64,x");
    expect(readPhoto("b", V)).toBeNull();
    expect(heldVersions("b")).toEqual([]);
    expect(readPhoto("a", V)).toBeNull(); // switching accounts emptied it
    rememberPhoto("a", V, "data:image/jpeg;base64,x");
    clearSenderPhotos();
    expect(readPhoto("a", V)).toBeNull();
  });
});

describe("reading the reply", () => {
  it("only ever builds an inline JPEG, never a URL from the server", () => {
    const slots = readReply("viewer-1", reply(ID(1), { name: "S", photo: V }, { [V]: "https://evil.example/x.jpg" }).body);
    expect(slots?.get(ID(1))).toEqual({ name: "S", photoUri: null });
  });
  it("sends one request per hundred rows, not one per row", async () => {
    mockPost.mockResolvedValue(reply());
    await fetchSenderSlots("viewer-1", Array.from({ length: 150 }, (_, i) => ID(i)));
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost.mock.calls[0][1].transactionIds).toHaveLength(100);
    expect(mockPost.mock.calls[1][1].have).toEqual([V]);
  });
  it.each([
    ["the feature is off", { kind: "response", status: 200, body: { ok: true, enabled: false, items: [], photos: {} } }],
    ["the server has no such route", { kind: "response", status: 404, body: null }],
  ])("stops asking for a while when %s", async (_, answer) => {
    mockPost.mockResolvedValue(answer);
    const now = jest.spyOn(Date, "now").mockReturnValue(1_000);
    await fetchSenderSlots("viewer-1", [ID(1)]);
    await fetchSenderSlots("viewer-1", [ID(1)]);
    expect(mockPost).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1_000 + OFF_RETRY_MS + 1);
    await fetchSenderSlots("viewer-1", [ID(1)]);
    expect(mockPost).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });
  it("asks only about incoming rows the server knows", () => {
    expect(candidateIds([row(1), row(2, { direction: "out" }), row(3, { sync_state: "pending" }), { id: "local-1", direction: "in" }, null])).toEqual([ID(1)]);
  });
});

describe("useSenderSlots", () => {
  const rows = [row(1)];
  it("checks again on each reload, and drops the photo when access ends", async () => {
    mockPost.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply(ID(1), null, {}));
    const hook = await renderHook((key: number) => useSenderSlots(rows, key), { initialProps: 1 });
    await waitFor(() => expect(hook.result.current.get(ID(1))?.photoUri).toBe("data:image/jpeg;base64,/9j/QUJD"));
    await hook.rerender(2);
    await waitFor(() => expect(hook.result.current.get(ID(1))).toEqual({ name: null, photoUri: null }));
    expect(mockPost).toHaveBeenCalledTimes(2);
  });
  it("keeps the layout but hides the photo when a check can't be made (offline)", async () => {
    mockPost.mockResolvedValueOnce(reply()).mockResolvedValueOnce({ kind: "network" });
    const hook = await renderHook((key: number) => useSenderSlots(rows, key), { initialProps: 1 });
    await waitFor(() => expect(hook.result.current.get(ID(1))?.photoUri).toBeTruthy());
    await hook.rerender(2);
    await waitFor(() => expect(hook.result.current.get(ID(1))).toEqual({ name: null, photoUri: null }));
  });
  it("shows nothing from the previous account or Space", async () => {
    mockPost.mockResolvedValueOnce(reply()).mockReturnValue(new Promise(() => {}));
    const hook = await renderHook((key: number) => useSenderSlots(rows, key), { initialProps: 1 });
    await waitFor(() => expect(hook.result.current.size).toBe(1));
    mockProfile.mockReturnValue({ profile: { id: "viewer-2" } });
    await hook.rerender(1);
    expect(hook.result.current.size).toBe(0);
  });
  it("does not wait for a slow reply", async () => {
    mockPost.mockReturnValue(new Promise(() => {}));
    const hook = await renderHook(() => useSenderSlots(rows, 1));
    expect(hook.result.current.size).toBe(0);
  });
});

describe("activity row", () => {
  const longName = "Jean-Baptiste Nsengiyumva Habimana Uwimana de la Très Longue Appellation";
  const txn = {
    id: ID(1), transaction_type: "money_received", direction: "in", status: "success", currency: "RWF",
    amount_rwf: 41000, fee_rwf: 0, counterparty_name: "SYNTHETIC SMS NAME", counterparty_reference: "REF-1",
    occurred_at: "2026-11-14T10:00:00Z", category: "Other",
  } as TransactionRow;
  const uri = "data:image/jpeg;base64,/9j/QUJD";

  it.each([false, true])("shows the photo beside a long name, keeping the row's own name (compact: %s)", async (compact) => {
    await render(<TransactionItem transaction={txn} compact={compact} sender={{ name: longName, photoUri: uri }} />);
    expect(screen.getByText("SYNTHETIC SMS NAME")).toBeTruthy();
    expect(screen.getByText(` · From ${longName}`).props.numberOfLines).toBe(1);
    expect(images()[0].props.source).toEqual({ uri });
    expect(screen.getByRole("button").props.accessibilityLabel).toBe(`SYNTHETIC SMS NAME, from ${longName}, open details`);
  });
  it("falls back to the assigned people sticker (never a photo) when no photo was shared", async () => {
    await render(<TransactionItem transaction={txn} sender={{ name: null, photoUri: null }} />);
    expect(images()).toHaveLength(0);
    const glyph = stickerById(contactAvatarFor(txn.counterparty_name ?? "").sticker)!.glyph;
    expect(screen.getAllByText(glyph, { includeHiddenElements: true }).length).toBeGreaterThan(0);
  });
  it("falls back to initials when the image fails to load", async () => {
    await render(<TransactionItem transaction={txn} sender={{ name: "Sam Synthetic", photoUri: uri }} />);
    await fireEvent(images()[0], "error");
    expect(images()).toHaveLength(0);
    expect(screen.getByText("SS", { includeHiddenElements: true })).toBeTruthy();
  });
  it("keeps the avatar out of the screen reader", async () => {
    await render(<TransactionItem transaction={txn} sender={{ name: null, photoUri: null }} />);
    expect(screen.queryByText("SS")).toBeNull(); // default queries skip hidden elements
  });
  it("leaves every other transaction as it was", async () => {
    await render(<TransactionItem transaction={txn} />);
    // The row's own initials badge is part of every row; no photo and no "From" are added.
    expect(images()).toHaveLength(0);
    expect(screen.queryByText(/From /)).toBeNull();
  });
});
