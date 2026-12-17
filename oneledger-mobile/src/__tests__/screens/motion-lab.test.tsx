import { render, screen } from "@testing-library/react-native";

import MotionLabRoute from "@/app/(app)/motion-lab";

const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/router-mock"),
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {} } }));

const dev = global as unknown as { __DEV__: boolean };
afterEach(() => { dev.__DEV__ = true; });

it("shows all ten effects in development", async () => {
  await render(<MotionLabRoute />);
  for (let n = 1; n <= 10; n++) expect(screen.getByText(new RegExp(`^${n}\\. `))).toBeTruthy();
});

it("turns ordinary users away", async () => {
  dev.__DEV__ = false;
  await render(<MotionLabRoute />);
  expect(mockRedirect).toHaveBeenCalledWith("/");
  expect(screen.queryByText("Motion Lab")).toBeNull();
});
