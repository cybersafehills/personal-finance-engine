// Where to go once the account questions are finished, when the person chose something
// at the end (Automatic Tracking). The questions live outside the signed-in area, so
// the choice is carried across the switch and used once.
let pending: string | null = null;

/**
 * Where someone goes when they chose nothing at the end: the balance question,
 * so Home shows a number from the first minute instead of "—". The screen is
 * skippable and only fills in a wallet that has no balance.
 */
export const FIRST_BALANCE_ROUTE = "/set-balance?first=1";

export function setAfterSetupRoute(path: string | null): void {
  pending = path;
}

export function takeAfterSetupRoute(): string | null {
  const path = pending;
  pending = null;
  return path;
}
