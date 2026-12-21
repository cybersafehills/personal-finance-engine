// The public support mailbox. OneLedger support mail uses @cybersafehills.com
// only. The address is never hard-coded: the owner sets SUPPORT_PUBLIC_EMAIL
// after verifying that the mailbox exists and is monitored. Until then the
// public page does not exist (404) and nothing in the apps shows an address.

const ADDRESS = /^[a-z0-9._%+-]{1,64}@cybersafehills\.com$/i;

export function publicSupportEmail(env: string | undefined): string | null {
  const v = (env ?? "").trim();
  return ADDRESS.test(v) ? v.toLowerCase() : null;
}
