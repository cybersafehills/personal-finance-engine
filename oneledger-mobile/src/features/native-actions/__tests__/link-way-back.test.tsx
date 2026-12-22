import { existsSync } from "node:fs";
import { join } from "node:path";
import { Stack, Tabs, router } from "expo-router";
import { act, renderRouter } from "expo-router/testing-library";
import { useEffect, useState } from "react";
import { Text } from "react-native";

import { redirectSystemPath } from "@/app/+native-intent";
import PairLink from "@/app/(app)/pair";
import { isTabPath } from "@/components/shell/useChromeScroll";
import { clearNativeActions, NATIVE_ACTIONS, SIMPLE } from "../routes";
import { useOpenPendingLink } from "../useOpenPendingLink";

// The real router, the real link intake and the real opener, over blank pages that have
// the app's own route names.

const ID = "11111111-1111-1111-1111-111111111111";
const APP = join(__dirname, "../../../app/(app)");
const TABS = ["index", "transactions", "plan", "pay", "inbox", "more"];
const PAGES = [
  "wallets", "pay-sheet", "pay-new", "request-new", "scan", "add-transaction", "requests", "referrals", "ussd/index",
  "notifications", "shortcuts", "capture", "left-to-spend", "settings", "connect", "insights", "budgets", "goals", "bills", "transaction/[id]", "wallet/[id]", "request/[id]", "person/[id]",
];
const Page = () => <Text>page</Text>;

/** As in the app's root: nothing while the session loads, then the signed-in pages. */
type Phase = "loading" | "locked" | "open";
const root: { setPhase: (phase: Phase) => void } = { setPhase: () => undefined };
function Root() {
  const [phase, set] = useState<Phase>("loading");
  useEffect(() => { root.setPhase = set; }, []);
  useOpenPendingLink(phase === "open");
  if (phase === "loading") return null;
  return (
    <Stack>
      <Stack.Protected guard><Stack.Screen name="(app)" /></Stack.Protected>
      <Stack.Protected guard={false}><Stack.Screen name="sign-in" /><Stack.Screen name="mfa" /></Stack.Protected>
    </Stack>
  );
}
const tree = () => ({
  _layout: Root,
  "(app)/_layout": () => <Stack />,
  "(app)/(tabs)/_layout": () => <Tabs>{TABS.map((name) => <Tabs.Screen key={name} name={name} />)}</Tabs>,
  ...Object.fromEntries(TABS.map((name) => [`(app)/(tabs)/${name}`, Page])),
  ...Object.fromEntries(PAGES.map((name) => [`(app)/${name}`, Page])),
  "(app)/pair": PairLink,
  "sign-in": Page,
  mfa: Page,
});

/** Every link the app accepts, with the page it ends on. */
const LINKS: [string, string][] = [
  ...[...SIMPLE].map((path): [string, string] => [`oneledger:/${path}`, path]),
  ...Object.entries(NATIVE_ACTIONS).map(([action, target]): [string, string] => [`oneledger://actions/${action}`, target.split("?")[0].replace("/(tabs)", "")]),
  ...["transaction", "wallet", "request", "person"].map((kind): [string, string] => [`oneledger://${kind}/${ID}`, `/${kind}/${ID}`]),
  ["oneledger://pair?c=olp_abcdefghijklmnopqrst", "/connect"],
  ["oneledger://referrals?code=K7MP2QXR", "/referrals"],
  ["oneledger://shortcuts/done", "/shortcuts"],
  ["oneledger://shortcuts/cancelled", "/shortcuts"],
  ["oneledger://shortcuts/failed", "/shortcuts"],
  ["oneledger://not-a-page", "/"],
// Someone signed in has no sign-in or code page to go to: the app just opens.
].map(([url, path]): [string, string] => [url, path === "/sign-in" || path === "/mfa" ? "/" : path]);

type Rendered = Awaited<ReturnType<typeof renderRouter>>;
async function launch(initialUrl = "/", phase: Phase = "open") {
  const app = await renderRouter(tree(), { initialUrl });
  await act(async () => root.setPhase(phase));
  return app;
}
const cold = (url: string, phase?: Phase) => launch(redirectSystemPath({ path: url, initial: true }) ?? "/", phase);
async function warm(url: string) {
  await act(async () => {
    const next = redirectSystemPath({ path: url, initial: false });
    if (next) router.navigate(next as never);
  });
}
const back = () => act(async () => router.back());
/** Back must reach a tab, where the bar with Home is. */
async function expectWayHome(app: Rendered) {
  for (let i = 0; i < 5 && !isTabPath(app.getPathname()); i++) {
    expect(router.canGoBack()).toBe(true);
    await back();
  }
  expect(isTabPath(app.getPathname())).toBe(true);
}

// Also forgets the last link, so the repeat guard does not carry over between tests.
beforeEach(() => { clearNativeActions(); });

it("uses page names that exist in the app", () => {
  const missing = [...TABS.map((name) => `(tabs)/${name}`), ...PAGES, "pair"].filter((name) => !existsSync(join(APP, `${name}.tsx`)));
  expect(missing).toEqual([]);
});

it.each(LINKS)("app closed, %s: opens %s with Home behind it", async (url, path) => {
  const app = await cold(url);
  expect(app.getPathname()).toBe(path);
  if (isTabPath(path)) return;
  await back();
  expect(app.getPathname()).toBe("/");
});

it.each(LINKS)("app open on Home, %s: opens %s and leads back", async (url, path) => {
  const app = await launch();
  await warm(url);
  expect(app.getPathname()).toBe(path);
  await expectWayHome(app);
});

it.each(LINKS)("another page open, %s: opens %s and leads back", async (url, path) => {
  const app = await launch();
  await act(async () => router.push("/settings" as never));
  await warm(url);
  // A sign-in link means nothing to someone signed in: they stay on their page.
  if (/(sign-in|mfa)$/.test(url)) expect(app.getPathname()).toBe("/settings");
  else {
    expect(app.getPathname()).toBe(path);
    if (!isTabPath(path)) {
      await back();
      expect(app.getPathname()).toBe("/settings");
    }
  }
  await expectWayHome(app);
});

it.each(["/pay-sheet", "/connect"])("takes the place of %s, which a page can't open on top of", async (sheet) => {
  const app = await launch();
  await act(async () => router.push(sheet as never));
  await warm("oneledger://wallets");
  expect(app.getPathname()).toBe("/wallets");
  await back();
  expect(app.getPathname()).toBe("/");
});

it("does not stack a second copy of the page that is already open", async () => {
  const app = await launch();
  await warm("oneledger://wallets");
  await warm("oneledger://wallets");
  await back();
  expect(app.getPathname()).toBe("/");
});

it("app closed and locked: waits for the unlock, then opens over Home", async () => {
  const app = await cold("oneledger://wallets", "locked");
  expect(app.getPathname()).toBe("/");
  await act(async () => root.setPhase("open"));
  expect(app.getPathname()).toBe("/wallets");
  await back();
  expect(app.getPathname()).toBe("/");
});

it("app open and locked: waits for the unlock, then opens over Home", async () => {
  const app = await launch("/", "locked");
  await warm("oneledger://wallets");
  expect(app.getPathname()).toBe("/");
  await act(async () => root.setPhase("open"));
  expect(app.getPathname()).toBe("/wallets");
  await back();
  expect(app.getPathname()).toBe("/");
});
