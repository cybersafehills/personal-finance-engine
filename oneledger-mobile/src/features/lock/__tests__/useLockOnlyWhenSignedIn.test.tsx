import { renderHook } from "@testing-library/react-native";

import { useLockOnlyWhenSignedIn } from "../useLockOnlyWhenSignedIn";

const mockRelease = jest.fn();
let mockLock = { loading: false, startupError: null as string | null, locked: true };
jest.mock("../LockProvider", () => ({ useLock: () => ({ ...mockLock, releaseAfterSignIn: mockRelease }) }));

beforeEach(() => { mockRelease.mockReset(); mockLock = { loading: false, startupError: null, locked: true }; });

describe("useLockOnlyWhenSignedIn", () => {
  it("lifts the lock while signed out, so the next sign-in isn't met by Face ID", async () => {
    await renderHook(() => useLockOnlyWhenSignedIn(true));
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("lifts it again when coming back from reading the emailed code locked it", async () => {
    mockLock.locked = false;
    const view = await renderHook(() => useLockOnlyWhenSignedIn(true));
    expect(mockRelease).not.toHaveBeenCalled();
    mockLock.locked = true;
    await view.rerender(undefined);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("never lifts it for a session on the phone, restored or still being restored", async () => {
    await renderHook(() => useLockOnlyWhenSignedIn(false));
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it("leaves it on while the lock's own setting is unknown", async () => {
    mockLock.loading = true;
    await renderHook(() => useLockOnlyWhenSignedIn(true));
    mockLock = { loading: false, startupError: "unreadable", locked: true };
    await renderHook(() => useLockOnlyWhenSignedIn(true));
    expect(mockRelease).not.toHaveBeenCalled();
  });
});
