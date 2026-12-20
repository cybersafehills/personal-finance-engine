import { bearerGet } from "@/api/bearer";

// The person's verified numbers (GET /api/mobile/phones). Verifying, choosing the
// primary one and removing are in features/onboarding/phone-verification.ts.

export type PhoneNumber = { id: string; msisdn: string; display: string; isPrimary: boolean };

export type PhonesResult =
  | { kind: "ok"; enabled: boolean; phones: PhoneNumber[] }
  | { kind: "unavailable" }
  | { kind: "error" };

export async function fetchPhones(): Promise<PhonesResult> {
  const res = await bearerGet("/api/mobile/phones");
  if (res.kind === "unconfigured") return { kind: "unavailable" };
  if (res.kind !== "response") return { kind: "error" };
  // A server without this endpoint.
  if (res.status === 404 || res.status === 405) return { kind: "unavailable" };
  const body = res.body as { enabled?: unknown; phones?: unknown } | null;
  if (res.status !== 200 || !Array.isArray(body?.phones)) return { kind: "error" };
  return { kind: "ok", enabled: body.enabled === true, phones: body.phones as PhoneNumber[] };
}
