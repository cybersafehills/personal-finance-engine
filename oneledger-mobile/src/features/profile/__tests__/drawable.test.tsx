// Android 7 has no picture for most people stickers. The list below is what its own font
// draws, read from an Android 7.0 (API 24) emulator with Paint.hasGlyph and checked by eye.
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import { SetupAvatar, type SetupAvatarState } from "@/features/journey/SetupAvatar";

import { Avatar } from "../Avatar";
import { AvatarPicker, describeAvatar } from "../AvatarPicker";
import { ContactAvatar, contactAvatarFor } from "../ContactAvatar";
import { canDrawSticker, resetDrawableForTests } from "../drawable";
import { DEFAULT_AVATAR, parseAvatar, profilePatch, STICKERS, type Avatar as AvatarValue } from "../model";
import { stickerById, stickerForKey } from "../stickers";

const mockAndroid7 = new Set([
  "sparkles", "sun", "leaf", "mountain", "rocket", "coffee", "cat", "wave",
  "woman", "man", "girl", "boy", "older-woman", "older-man", "blond",
  "turban", "tuxedo", "veil", "raising-hand", "shrugging", "gesturing-ok", "walking", "running", "biking", "lifting",
  "family", "family-two-mums",
]);
let mockModule = true;
const mockCanDraw = jest.fn((glyph: string) => {
  const { STICKERS: all } = jest.requireActual<typeof import("../model")>("../model");
  return mockAndroid7.has(all.find((s) => s.glyph === glyph)!.id.replace(/-t[1-5]$/, ""));
});
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) => name === "OneLedgerEmoji" && mockModule ? { canDraw: mockCanDraw } : null,
}));

const before = { OS: Platform.OS, Version: Platform.Version };
function phone(OS: string, Version: number | string) {
  Object.defineProperty(Platform, "OS", { configurable: true, value: OS });
  Object.defineProperty(Platform, "Version", { configurable: true, value: Version });
}
beforeEach(() => { mockModule = true; mockCanDraw.mockClear(); resetDrawableForTests(); phone("android", 24); });
afterAll(() => phone(before.OS, before.Version));

const text = (value: string) => screen.queryByText(value, { includeHiddenElements: true });
const sticker = (id: string): AvatarValue => ({ kind: "sticker", color: "mint", sticker: id, path: null });
const picker = (avatar: AvatarValue, gender: "male" | "female" | null = null, onChange = jest.fn()) => (
  <AvatarPicker avatar={avatar} gender={gender} onChange={onChange} savedPath={null} hasPhoto={false} picking={false} busy={false} onChoosePhoto={jest.fn()} width={340} bleed={20} />
);

describe("which phones can draw a sticker", () => {
  it("never asks an iPhone or Android 11 and later: every sticker stays", () => {
    for (const [os, version] of [["ios", "16.4"], ["android", 30], ["android", 36]] as const) {
      phone(os, version);
      expect(STICKERS.every((s) => canDrawSticker(s.glyph))).toBe(true);
    }
    expect(mockCanDraw).not.toHaveBeenCalled();
  });
  it("asks an older Android phone once per sticker", () => {
    expect(canDrawSticker("🧑🏾")).toBe(false);
    expect(canDrawSticker("🧑🏾")).toBe(false);
    expect(canDrawSticker("👩🏾")).toBe(true);
    expect(mockCanDraw).toHaveBeenCalledTimes(2);
  });
  it("keeps the stickers when the app has no way to ask", () => {
    mockModule = false;
    expect(canDrawSticker("🧑🏾")).toBe(true);
  });
});

describe("pictures on Android 7", () => {
  it("shows a contact's initials, in the initials style, instead of an empty box", async () => {
    await render(<ContactAvatar name="Aline Uwase" />);
    expect(text(stickerForKey("aline uwase").glyph)).toBeNull();
    expect(text("AU")).toHaveStyle({ fontFamily: "Geist_600SemiBold", fontSize: 44 * 0.36 });
  });
  it("shows a person symbol when the contact is only a number", async () => {
    const number = Array.from({ length: 50 }, (_, i) => `07810000${10 + i}`).find((n) => !stickerForKey(n).id.startsWith("blond"))!;
    await render(<ContactAvatar name={number} />);
    expect(text(stickerForKey(number).glyph)).toBeNull();
    expect(text("0")).toBeNull();
  });
  it("still shows the stickers it can draw", async () => {
    await render(<Avatar name="Aline Uwase" avatar={sticker("woman-t4")} />);
    expect(text("👩🏾")).toBeTruthy();
  });
  it("a job sticker, which would split into a person and an object, becomes initials", async () => {
    await render(<Avatar name="Aline Uwase" avatar={sticker("woman-farmer-t5")} />);
    expect(text("AU")).toBeTruthy();
  });
  it("shows the sticker on Android 11", async () => {
    phone("android", 30);
    await render(<ContactAvatar name="Aline Uwase" />);
    expect(text(stickerForKey("aline uwase").glyph)).toBeTruthy();
  });
  it("never changes what is assigned or saved", () => {
    const id = "11111111-0000-4000-8000-000000000000";
    const assigned = contactAvatarFor("Aline Uwase");
    expect(parseAvatar(sticker("woman-farmer-t5"), id)).toEqual(sticker("woman-farmer-t5"));
    expect(profilePatch("Aline", "Uwase", sticker("woman-farmer-t5"), id).profile_avatar).toEqual(sticker("woman-farmer-t5"));
    phone("ios", "18.0");
    expect(contactAvatarFor("Aline Uwase")).toEqual(assigned);
  });
});

describe("choosing an avatar on Android 7", () => {
  const drawn = () => screen.getAllByRole("button", { includeHiddenElements: true }).length;
  it("offers only stickers it can draw, and leaves out a category with none", async () => {
    await render(picker(sticker("woman-farmer-t5")));
    expect(screen.queryByText("At work")).toBeNull();
    expect(screen.getByText("Everyday")).toBeTruthy();
    // Their sticker is from the missing category, so the picker opens on the first one.
    expect(text("👩🏿")).toBeTruthy();
    expect(text("🧑🏿")).toBeNull();
    expect(drawn()).toBeGreaterThan(6);
  });
  it("starts someone without a sticker on one it can draw", async () => {
    for (const [gender, id] of [[null, "blond"], ["male", "man"], ["female", "woman"]] as const) {
      const onChange = jest.fn();
      const view = await render(picker(DEFAULT_AVATAR, gender, onChange));
      await fireEvent.press(screen.getByText("Sticker"));
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ kind: "sticker", sticker: id }));
      await view.unmount();
    }
  });
  it("is unchanged on Android 11: every category, starting on the plain person", async () => {
    phone("android", 30);
    const onChange = jest.fn();
    await render(picker(DEFAULT_AVATAR, null, onChange));
    await fireEvent.press(screen.getByText("Sticker"));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ sticker: "person" }));
    await screen.rerender(picker(sticker("woman-farmer-t5")));
    expect(screen.getByText("At work")).toBeTruthy();
  });
  it("describes what is really shown", () => {
    expect(describeAvatar(sticker("woman-farmer-t5"), false)).toMatch(/your initials/);
    expect(describeAvatar(sticker("woman-t5"), false)).toMatch(/Woman/);
  });
  it("setup offers skin tones only for a sticker it can draw", async () => {
    const state = (id: string) => ({ avatar: sticker(id), photoUrl: null, savedPath: null, choose: jest.fn() }) as unknown as SetupAvatarState;
    await render(<SetupAvatar state={state("man-office-t3")} gender="male" name="Yves" busy={false} />);
    expect(screen.queryByTestId("setup-avatar-tones")).toBeNull();
    expect(text("Y")).toBeTruthy();
    expect(text(stickerById("man-office-t3")!.glyph)).toBeNull();
    await screen.rerender(<SetupAvatar state={state("man-t3")} gender="male" name="Yves" busy={false} />);
    expect(screen.getByTestId("setup-avatar-tones")).toBeTruthy();
  });
});
