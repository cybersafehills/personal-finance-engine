// Where to go once the account questions are finished, when the person chose something
// at the end (Automatic Tracking). The questions live outside the signed-in area, so
// the choice is carried across the switch and used once.
let pending: string | null = null;

export function setAfterSetupRoute(path: string | null): void {
  pending = path;
}

export function takeAfterSetupRoute(): string | null {
  const path = pending;
  pending = null;
  return path;
}
