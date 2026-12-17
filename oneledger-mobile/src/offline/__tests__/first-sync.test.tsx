import { render } from "@testing-library/react-native";

import { FirstSync } from "../FirstSync";

let mockSpace: string | null = null;
let mockAvailable = false;
const mockSync = jest.fn(async () => {});
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: mockSpace }) }));
jest.mock("@/offline/offline-context", () => ({ useOffline: () => ({ available: mockAvailable, syncNow: mockSync }) }));

beforeEach(() => { mockSpace = null; mockAvailable = false; mockSync.mockClear(); });

it("waits for the Space on a first sign-in, then syncs once", async () => {
  mockAvailable = true;
  const view = await render(<FirstSync />);
  expect(mockSync).not.toHaveBeenCalled();
  mockSpace = "w1";
  await view.rerender(<FirstSync />);
  expect(mockSync).toHaveBeenCalledTimes(1);
  mockSpace = "w2";
  await view.rerender(<FirstSync />);
  expect(mockSync).toHaveBeenCalledTimes(1);
});

it("waits for the database when the Space is known first", async () => {
  mockSpace = "w1";
  const view = await render(<FirstSync />);
  expect(mockSync).not.toHaveBeenCalled();
  mockAvailable = true;
  await view.rerender(<FirstSync />);
  expect(mockSync).toHaveBeenCalledTimes(1);
});
