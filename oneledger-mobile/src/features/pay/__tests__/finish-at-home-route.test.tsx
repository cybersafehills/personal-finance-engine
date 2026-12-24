import { Stack, Tabs, router } from "expo-router";
import { act, renderRouter } from "expo-router/testing-library";
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { clearPaymentUpdate, useFinishAtHome } from "../payment-update";

// The real router over blank pages with the app's own route names: a finished payment must land
// on the Home tab itself, because nothing else shows where that payment stands.

jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));

const TABS = ["index", "transactions", "plan", "pay", "inbox", "more"];
const Page = () => <Text>page</Text>;
function Pay() {
  const finish = useFinishAtHome();
  return <Text onPress={() => finish("i1")}>pay</Text>;
}
const tree = {
  _layout: () => <Stack />,
  "(app)/_layout": () => <Stack />,
  "(app)/(tabs)/_layout": () => <Tabs>{TABS.map((name) => <Tabs.Screen key={name} name={name} />)}</Tabs>,
  ...Object.fromEntries(TABS.map((name) => [`(app)/(tabs)/${name}`, Page])),
  "(app)/pay-new": Pay,
  "(app)/ekash": Pay,
  "(app)/transaction/[id]": Page,
};

afterEach(async () => { await act(async () => clearPaymentUpdate()); });

it.each([
  ["Home", "/", ["/pay-new"]],
  ["another tab", "/more", ["/ekash"]],
  ["a transaction opened from the Transactions tab", "/transactions", ["/transaction/1", "/pay-new"]],
  ["a link, with nothing behind it", "/pay-new", []],
])("lands on the Home tab when paying from %s", async (_from, initialUrl, pushes) => {
  const app = await renderRouter(tree, { initialUrl });
  for (const href of pushes) await act(async () => router.push(href as never));
  await fireEvent.press(screen.getByText("pay"));
  expect(app.getPathname()).toBe("/");
  expect(app.getSegments()).toEqual(["(app)", "(tabs)"]);
  // The payment page is gone, so Back can't return to a form that was already sent.
  expect(router.canGoBack()).toBe(false);
});
