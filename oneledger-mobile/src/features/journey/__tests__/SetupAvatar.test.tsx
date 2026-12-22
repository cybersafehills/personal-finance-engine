// The small avatar box on the name step: optional, and saved only when it was used.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";

import type { Gender } from "@/features/profile/gender";

import { SetupAvatar, useSetupAvatar } from "../SetupAvatar";

const mockSave = jest.fn(async (..._a: unknown[]): Promise<unknown> => _a[3]);
jest.mock("@/features/profile/service", () => ({
  getProfile: async () => { throw new Error("offline"); },
  saveProfile: (...a: unknown[]) => mockSave(...a),
}));
const mockPick = jest.fn(async () => ({ uri: "file:///me.jpg", base64: "abcd" }));
jest.mock("@/features/profile/photo-picker", () => ({ pickProfilePhoto: () => mockPick() }));

beforeEach(() => { mockSave.mockClear(); mockSave.mockImplementation(async (..._a: unknown[]) => _a[3]); });

function Step({ start = "male" as Gender }) {
  const [gender, setGender] = useState<Gender>(start);
  const [result, setResult] = useState("");
  const state = useSetupAvatar("u1", gender);
  return (
    <>
      <SetupAvatar state={state} gender={gender} name="Yves" busy={false} />
      <Text testID="sticker">{state.avatar.sticker}</Text>
      <Text testID="result">{result}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="switch" onPress={() => setGender("female")} />
      <Pressable accessibilityRole="button" accessibilityLabel="continue" onPress={() => void state.save("Yves", "").then((r) => setResult(r.ok ? "on" : r.message))} />
    </>
  );
}
const sticker = () => screen.getByTestId("sticker").props.children as string;
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const slideTo = async (x: number, move = false) => {
  const bar = screen.getByTestId("setup-avatar-tones");
  await act(async () => { bar.props[move ? "onResponderMove" : "onResponderGrant"]({ nativeEvent: { locationX: x } }); });
};
const layout = () => fireEvent(screen.getByTestId("setup-avatar-tones"), "layout", { nativeEvent: { layout: { width: 240 } } });

test("a finger slides through the tones of the same sticker, and Continue saves it", async () => {
  await render(<Step />);
  await layout();
  const role = sticker().replace(/-t\d$/, "");
  await slideTo(230);
  expect(sticker()).toBe(`${role}-t5`);
  await slideTo(90, true);
  expect(sticker()).toBe(`${role}-t2`);
  // Past either end it stays on the last tone.
  await slideTo(-50, true);
  expect(sticker()).toBe(role);
  await slideTo(130, true);
  await press("continue");
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith("u1", "Yves", "", expect.objectContaining({ kind: "sticker", sticker: `${role}-t3` }), null));
});

test("someone who leaves it alone goes straight on, with nothing saved", async () => {
  await render(<Step />);
  await press("continue");
  await waitFor(() => expect(screen.getByTestId("result").props.children).toBe("on"));
  expect(mockSave).not.toHaveBeenCalled();
});

test("a screen reader can step through the tones", async () => {
  await render(<Step />);
  await layout();
  await slideTo(10);
  await fireEvent(screen.getByTestId("setup-avatar-tones"), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  expect(sticker()).toMatch(/-t1$/);
});

test("tapping the picture opens every choice, and a photo is saved with the step", async () => {
  await render(<Step />);
  await press("Change avatar");
  await fireEvent.press(screen.getByText("Photo"));
  await press("Choose a photo");
  await press("Done");
  // No skin tones for a photo.
  expect(screen.queryByTestId("setup-avatar-tones")).toBeNull();
  await press("continue");
  await waitFor(() => expect(mockSave).toHaveBeenCalledWith("u1", "Yves", "", expect.objectContaining({ kind: "photo" }), "abcd"));
});

test("changing the answer after saving replaces an avatar that no longer fits", async () => {
  await render(<Step />);
  await layout();
  await slideTo(230);
  await press("continue");
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  await press("switch");
  expect(sticker()).toMatch(/woman/);
  await press("continue");
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(2));
  expect(mockSave.mock.calls[1][3]).toMatchObject({ sticker: expect.stringMatching(/woman/) });
});

test("a failed save says so once and never holds anyone back", async () => {
  mockSave.mockRejectedValue(new Error("no network"));
  await render(<Step />);
  await layout();
  await slideTo(230);
  await press("continue");
  await waitFor(() => expect(screen.getByTestId("result").props.children).toMatch(/could not be saved/));
  await press("continue");
  await waitFor(() => expect(screen.getByTestId("result").props.children).toBe("on"));
  expect(mockSave).toHaveBeenCalledTimes(1);
});
