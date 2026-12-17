export function verifiedStoreUrl(value: string | undefined, store: "ios" | "android"): string | undefined {
  if (!value?.trim()) return undefined;
  const url = new URL(value.trim());
  const valid = url.protocol === "https:" && !url.username && !url.password && !url.port && (
    store === "ios"
      ? url.hostname === "apps.apple.com" && /\/app\/(?:[^/]+\/)?id\d+(?:\/|$)/.test(url.pathname)
      : url.hostname === "play.google.com" && url.pathname === "/store/apps/details" && /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/.test(url.searchParams.get("id") || "")
  );
  if (!valid) throw new Error(`Use a real HTTPS ${store === "ios" ? "App Store" : "Google Play"} product URL.`);
  return url.toString();
}
