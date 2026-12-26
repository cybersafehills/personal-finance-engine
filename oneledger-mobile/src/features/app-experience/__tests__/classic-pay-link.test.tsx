import { Stack, Tabs, router } from "expo-router";
import { act, renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import { redirectSystemPath } from "@/app/+native-intent";
import PayTab from "@/app/(app)/(tabs)/pay";
import { NavigationChromeContext } from "@/components/shell/NavigationChromeContext";
import { clearNativeActions } from "@/features/native-actions/routes";
import { useOpenPendingLink } from "@/features/native-actions/useOpenPendingLink";

// The real router: an "Open Pay" link in Classic opens Classic's Pay with Home behind it.
// A phone can also miss the "left this page" signal, which this router never does: that
// case (the next link stuck on "Loading…") is in keep-apart.test.tsx.

jest.mock("../MinimalTheme", () => ({ useMinimalMode: () => false }));
jest.mock("../MinimalPay", () => ({ MinimalPay: () => null }));

const chrome = { payOn: true, assistedOn: true, configLoaded: true, setCompact: () => {} } as never;
const Page = () => <Text>page</Text>;
function Root() {
  useOpenPendingLink(true);
  return <NavigationChromeContext.Provider value={chrome}><Stack /></NavigationChromeContext.Provider>;
}
const tree = {
  _layout: Root,
  "(tabs)/_layout": () => <Tabs><Tabs.Screen name="index" /><Tabs.Screen name="pay" options={{ href: null }} /></Tabs>,
  "(tabs)/index": Page, "(tabs)/pay": PayTab, "pay-new": Page, settings: Page,
};
/** A new link: the same one twice within a second counts once, so forget the last. */
const link = (path: string) => act(async () => { clearNativeActions(); redirectSystemPath({ path, initial: false }); });
const back = () => act(async () => router.back());

beforeEach(() => clearNativeActions());

it("opens Pay over Home again and again", async () => {
  const app = await renderRouter(tree, { initialUrl: "/" });
  for (const url of ["oneledger://pay", "oneledger://actions/express", "oneledger://pay"]) {
    await link(url);
    expect(app.getPathname()).toBe("/pay-new");
    await back();
    expect(app.getPathname()).toBe("/");
  }
});

it("opens Pay when Pay or another page is already open", async () => {
  const app = await renderRouter(tree, { initialUrl: "/" });
  await link("oneledger://pay");
  await link("oneledger://actions/express");
  expect(app.getPathname()).toBe("/pay-new");
  await act(async () => router.push("/settings" as never));
  await link("oneledger://pay");
  expect(app.getPathname()).toBe("/pay-new");
  await back();
  expect(app.getPathname()).toBe("/");
});
