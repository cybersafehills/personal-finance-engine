import { act, render } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { Text } from "react-native";

import { resetJourneyLookForTests, setJourneyLook } from "@/features/journey/look";
import { contrastRatio } from "@/theme/contrast";
import { authScenes } from "@/theme/journey-art";

import { AuthScene } from "../AuthScene";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));

afterEach(() => resetJourneyLookForTests());

it("turns the phone's clock and battery light on the night scene, dark by day", async () => {
  resetJourneyLookForTests(() => new Date(2026, 11, 17, 12));
  const bar = jest.spyOn(Stack, "Screen");
  await render(<AuthScene title="Welcome back" subtitle="Sign in to see your money."><Text>form</Text></AuthScene>);
  expect(bar.mock.calls.at(-1)?.[0].options).toEqual({ statusBarStyle: "dark" });
  await act(async () => setJourneyLook("night"));
  expect(bar.mock.calls.at(-1)?.[0].options).toEqual({ statusBarStyle: "light" });
});

it.each(["day", "night"] as const)("keeps the company line readable on the hill by %s", (look) => {
  expect(contrastRatio(authScenes[look].onHill, authScenes[look].hillNear)).toBeGreaterThanOrEqual(4.5);
});
