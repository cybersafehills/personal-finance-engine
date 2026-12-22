import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { DECIDE_LIMIT_MS, PROMPT_GAP_MS, resetPromptsForTests, usePromptsQuiet, usePromptTurn, type PromptId, type PromptWish } from "../prompt-queue";
const TOUR_GAP_MS = 8000;

function Prompt({ id, wish, gap }: { id: PromptId; wish: PromptWish; gap?: number }) {
  return usePromptTurn(id, wish, gap) ? <Text>{id}</Text> : null;
}
const Quiet = () => <Text>{usePromptsQuiet() ? "quiet" : "busy"}</Text>;
const page = (wishes: Partial<Record<PromptId, PromptWish>>) => (
  <>
    {(Object.entries(wishes) as [PromptId, PromptWish][]).map(([id, wish]) => <Prompt key={id} id={id} wish={wish} gap={id === "tour" ? TOUR_GAP_MS : undefined} />)}
    <Quiet />
  </>
);
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const shown = () => (["update-required", "after-setup", "choose-style", "update", "tour"] as const).filter((id) => screen.queryByText(id));

beforeEach(() => { jest.useFakeTimers(); resetPromptsForTests(); });
afterEach(() => jest.useRealTimers());

it("shows one at a time, in order, each after the one before is closed and a quiet moment", async () => {
  const ui = await render(page({ tour: "waiting", update: "waiting", "choose-style": "waiting" }));
  await wait(60_000);
  expect(shown()).toEqual(["choose-style"]);
  await ui.rerender(page({ tour: "waiting", update: "waiting", "choose-style": "idle" }));
  expect(shown()).toEqual([]);
  await wait(PROMPT_GAP_MS);
  expect(shown()).toEqual(["update"]);
  await wait(60_000);
  await ui.rerender(page({ tour: "waiting", update: "idle", "choose-style": "idle" }));
  await wait(TOUR_GAP_MS - 100);
  expect(shown()).toEqual([]);
  await wait(200);
  expect(shown()).toEqual(["tour"]);
});

it("holds later ones back while an earlier one may still turn out to be due", async () => {
  const ui = await render(page({ "after-setup": "deciding", tour: "waiting" }));
  await wait(DECIDE_LIMIT_MS - 100);
  expect(shown()).toEqual([]);
  expect(screen.getByText("busy")).toBeTruthy();
  await ui.rerender(page({ "after-setup": "idle", tour: "waiting" }));
  await wait(TOUR_GAP_MS);
  expect(shown()).toEqual(["tour"]);
});

it("starts the tour's quiet time again when the person leaves Home and comes back", async () => {
  const ui = await render(page({ tour: "waiting" }));
  await wait(TOUR_GAP_MS - 1000);
  await ui.rerender(page({ tour: "idle" }));
  await ui.rerender(page({ tour: "waiting" }));
  await wait(TOUR_GAP_MS - 1000);
  expect(shown()).toEqual([]);
  await wait(1100);
  expect(shown()).toEqual(["tour"]);
});

it("lets a tour the person asked for run, and keeps the others waiting", async () => {
  await render(page({ update: "waiting", tour: "showing" }));
  await wait(60_000);
  expect(shown()).toEqual(["tour"]);
});

it("stops holding the others back when an answer never comes, as with no connection", async () => {
  await render(page({ "choose-style": "deciding", tour: "waiting" }));
  await wait(DECIDE_LIMIT_MS - 100);
  expect(shown()).toEqual([]);
  // Home has been quiet all along, so the tour's own wait is already over.
  await wait(200);
  expect(shown()).toEqual(["tour"]);
});

it("lets the page's own timers run once a missing answer is given up on", async () => {
  await render(page({ "choose-style": "deciding" }));
  expect(screen.getByText("busy")).toBeTruthy();
  await wait(DECIDE_LIMIT_MS + 100);
  expect(screen.getByText("quiet")).toBeTruthy();
});
