// The address a request came from, for rate limits. A caller can write any
// header, so only one that our host sets itself may be believed.
//
// On Vercel the platform replaces x-vercel-forwarded-for, x-real-ip and
// x-forwarded-for with the address it saw
// (https://vercel.com/docs/headers/request-headers). The first is read first
// because another proxy in front could still rewrite the other two.
//
// Anywhere else (local, tests) nothing replaces them: a proxy adds its own entry
// at the end of x-forwarded-for, so the last one is the only one worth reading.

type HeaderReader = { get(name: string): string | null };

export function clientIp(
  headers: HeaderReader,
  onVercel: boolean = process.env.VERCEL === "1",
): string {
  const entries = (name: string) =>
    (headers.get(name) ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const address = onVercel
    ? entries("x-vercel-forwarded-for")[0] ?? entries("x-real-ip")[0] ??
      entries("x-forwarded-for")[0]
    : entries("x-forwarded-for").at(-1);
  return address ?? "unknown";
}
