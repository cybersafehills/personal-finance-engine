import "server-only";
import { smsUrl, submitSms, type SmsResult } from "./provider";

/** The only provider entry point. No content or token enters diagnostics. */
export async function sendSms(msisdn: string, text: string): Promise<SmsResult> {
  return submitSms({
    url: smsUrl(process.env.PHONE_SMS_TRANSPORT, process.env.PINDO_BASE_URL, process.env.PINDO_API_TOKEN, process.env.VERCEL),
    token: process.env.PINDO_API_TOKEN,
    sender: process.env.PINDO_SENDER_ID,
    minorScale: Number(process.env.PINDO_COST_MINOR_SCALE),
    noncharged: (process.env.PINDO_NONCHARGE_HTTP_STATUSES ?? "").split(","),
  }, msisdn, text);
}
