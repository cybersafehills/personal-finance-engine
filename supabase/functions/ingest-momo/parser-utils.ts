export function normalizeMessage(input: string): string {
  return input
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function parseNumber(value?: string | null): number | null {
  if (!value) return null;

  const cleaned = value
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .trim();

  const parsed = Number(cleaned);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return parsed;
}

export function parseOccurredAt(date: string, time: string): string {
  // MTN Rwanda SMS timestamps are expressed in Rwanda local time.
  // Rwanda uses UTC+02:00.
  return `${date}T${time}+02:00`;
}

export function extractFee(message: string): number {
  const match = message.match(/Fee[:.\s]*([\d,]+)\s*RWF/i) ??
    message.match(/Fee\s+([\d,]+)\s*RWF/i);

  return parseNumber(match?.[1]) ?? 0;
}

export function extractBalance(message: string): number | null {
  const match = message.match(/Balance[:.\s]*([\d,]+)\s*RWF/i) ??
    message.match(/Balance:\s*([\d,]+)/i);

  return parseNumber(match?.[1]);
}

export function extractTransactionId(message: string): string | null {
  const patterns = [
    /TxId[:.\s]*([0-9]+)/i,
    /FT\s*Id[:.\s]*([0-9]+)/i,
  ];

  for (const pattern of patterns) {
    const match = message.match(pattern);

    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * The device-supplied `received_at`, as a canonical UTC ISO string, or null.
 *
 * The value is client-controlled and is written to timestamptz columns
 * (momo_messages.device_received_at, raw_financial_events.received_at). An
 * unparseable string (an iOS Shortcut that sends a localized date, "N/A", an
 * empty variable) used to make that insert fail, so the endpoint answered
 * 500 and the Shortcut retried the same message forever: the transaction was
 * never recorded. It is evidence metadata, not an input to any financial
 * decision, so anything that is not a plausible instant is dropped (null)
 * and ingestion carries on. "Plausible" = parseable, after 2000-01-01 and no
 * more than one day ahead of `nowMs`.
 */
export function normalizeDeviceReceivedAt(
  value: unknown,
  nowMs: number = Date.now(),
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  if (ms < Date.UTC(2000, 0, 1) || ms > nowMs + 24 * 60 * 60 * 1000) {
    return null;
  }
  return new Date(ms).toISOString();
}

/** How long a message may sit in "processing" before a redelivery may retry it. */
export const STALE_PROCESSING_MS = 5 * 60 * 1000;

/**
 * True when a "processing" message has had no attempt for STALE_PROCESSING_MS,
 * i.e. the worker that claimed it is gone. An unknown/unparseable timestamp is
 * treated as stale (the row can only be recovered by a retry).
 */
export function isStaleProcessing(
  lastAttemptAt: string | null | undefined,
  nowMs: number,
): boolean {
  if (!lastAttemptAt) return true;
  const ms = Date.parse(lastAttemptAt);
  if (!Number.isFinite(ms)) return true;
  return nowMs - ms > STALE_PROCESSING_MS;
}

/**
 * A log-safe view of a database/client error: its code and message only.
 *
 * PostgREST/Postgres errors carry `details` such as
 * `Failing row contains (..., 'Payment of 5,000 RWF to ...', ...)`, which
 * would copy the raw SMS and ledger values into the function logs
 * (handoff invariant 7: routine logs must not contain raw financial text).
 */
export function safeDbError(
  error: unknown,
): { code: string | null; message: string } {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; message?: unknown };
    return {
      code: typeof e.code === "string" ? e.code : null,
      message: typeof e.message === "string"
        ? e.message.slice(0, 300)
        : "unknown_error",
    };
  }
  return { code: null, message: "unknown_error" };
}
