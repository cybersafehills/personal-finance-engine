import "server-only";
import { isLogTransport } from "./gate";

// Pindo (Rwanda) single SMS: https://docs.pindo.ai/docs/messaging/send-sms
// PINDO_BASE_URL points the browser tests at a stand-in; leave it unset otherwise.
const pindoUrl = () => `${process.env.PINDO_BASE_URL || "https://api.pindo.io"}/v1/sms/`;

/** True when the gateway accepted the message. Never logs the number or the text in production. */
export async function sendSms(msisdn: string, text: string): Promise<boolean> {
  if (isLogTransport()) {
    console.log(`[sms:dev] to +${msisdn}: ${text}`);
    return true;
  }
  try {
    const res = await fetch(pindoUrl(), {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.PINDO_API_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ to: `+${msisdn}`, text, sender: process.env.PINDO_SENDER_ID || "OneLedger" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("sendSms: gateway refused with status", res.status);
    return res.ok;
  } catch (err) {
    console.error("sendSms: gateway unreachable:", err instanceof Error ? err.name : "unknown");
    return false;
  }
}
