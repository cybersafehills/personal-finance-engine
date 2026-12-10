// "Create account" on the welcome pages. The sign-up screen only exists once the welcome
// has been marked seen, so the choice is carried across that switch and used once by
// the sign-in screen, which then opens sign-up. Accounts are made in the app, not the web.
let pending = false;

export function setPendingSignUp(): void {
  pending = true;
}

export function takePendingSignUp(): boolean {
  const was = pending;
  pending = false;
  return was;
}
