// Pure provider contract. The server-only adapter supplies credentials and fetch.
export type SmsResult = { state: "accepted"; providerId: string; charge: number | null }
  | { state: "not_sent" | "unknown" };

export function smsUrl(transport?: string, override?: string, token?: string, hosted?: string): string | null {
  if (!override) return !transport || transport === "pindo" ? "https://api.pindo.io/v1/sms/" : null;
  if (transport !== "stand-in" || hosted || token !== "e2e-stand-in" || !/^http:\/\/127\.0\.0\.1:\d+$/.test(override)) return null;
  return `${override}/v1/sms/`;
}

export function smsCharge(value: unknown, scale: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
      !Number.isSafeInteger(scale) || scale < 1) return null;
  const charge = Math.ceil(value * scale);
  return Number.isSafeInteger(charge) ? charge : null;
}

export async function submitSms(config: {
  url: string | null; token?: string; sender?: string; minorScale: number; noncharged: string[];
}, msisdn: string, text: string, request: typeof fetch = fetch): Promise<SmsResult> {
  if (!config.url || !config.token || !config.sender) return { state: "not_sent" };
  try {
    const res = await request(config.url, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ to: `+${msisdn}`, text, sender: config.sender }),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 201) {
      return { state: res.status >= 400 && res.status < 500 && config.noncharged.includes(String(res.status)) ? "not_sent" : "unknown" };
    }
    const body = await res.json();
    if (typeof body.sms_id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.sms_id) || body.status !== "sent") return { state: "unknown" };
    return { state: "accepted", providerId: body.sms_id, charge: smsCharge(body.total_cost, config.minorScale) };
  } catch {
    return { state: "unknown" };
  }
}
