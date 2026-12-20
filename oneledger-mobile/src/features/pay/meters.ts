import { bearerGet, bearerPost, type BearerResponse } from "@/api/bearer";

// Saved electricity meters, through /api/mobile/meters. The list is a
// convenience: when it can't be read the number is typed instead.

export type Meter = { id: string; name: string; meter: string; isDefault: boolean };

export function parseMeters(body: unknown): Meter[] {
  const list = (body as { meters?: unknown } | null)?.meters;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (m): m is Meter => typeof m === "object" && m !== null && typeof m.id === "string" && typeof m.meter === "string" && typeof m.name === "string",
  );
}

const ok = (res: BearerResponse) => res.kind === "response" && res.status === 200;

export async function fetchMeters(): Promise<Meter[]> {
  const res = await bearerGet("/api/mobile/meters");
  return res.kind === "response" && res.status === 200 ? parseMeters(res.body) : [];
}

export async function saveMeter(input: { meterNumber: string; name?: string; makeDefault: boolean }): Promise<boolean> {
  return ok(await bearerPost("/api/mobile/meters", input));
}
