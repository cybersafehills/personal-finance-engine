/**
 * The token in a OneLedger payment request link, or null. Only our own origin
 * and exactly /r/<64 hex> count; the server checks the token again.
 */
export function requestTokenFromLink(raw: string, apiBaseUrl: string | null | undefined): string | null {
  const base = apiBaseUrl?.replace(/\/+$/, "");
  const text = raw.trim();
  if (!base || !text.startsWith(`${base}/r/`)) return null;
  const token = text.slice(base.length + 3);
  return /^[0-9a-f]{64}$/.test(token) ? token : null;
}
