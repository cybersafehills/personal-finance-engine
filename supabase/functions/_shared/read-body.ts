// Bounded request-body reader for the public (verify_jwt = false) functions.
// `req.json()` / `req.text()` buffer whatever the caller sends; this keeps at
// most `maxBytes`. Content-Length can be absent or wrong, so the stream is
// counted as it arrives.
//
// An oversized body is still read (and thrown away) before refusing it: when a
// function answers with the upload unread, the caller can be left waiting with
// no response at all.

/** Oversized bodies are drained up to this much, then cut off. */
const MIN_DRAIN_BYTES = 1024 * 1024;

/** The body as text, or null when it is larger than `maxBytes`. */
export async function readTextWithLimit(
  req: Request,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  let tooLarge = Number.isFinite(declared) && declared > maxBytes;
  if (!req.body) return tooLarge ? null : "";

  const drainBytes = Math.max(maxBytes * 2, MIN_DRAIN_BYTES);
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return tooLarge ? null : text + decoder.decode();
    received += value.byteLength;
    if (received > drainBytes) {
      await reader.cancel();
      return null;
    }
    if (received > maxBytes) tooLarge = true;
    if (tooLarge) text = "";
    else text += decoder.decode(value, { stream: true });
  }
}

/** A sender that never finishes must not hold the reply open. */
const DRAIN_DEADLINE_MS = 5000;

/**
 * Wraps a handler so that a reply sent before the body was read (a failed key
 * check, say) first takes in and discards the upload, for the same reason.
 */
export function withBodyDrained(
  handler: (req: Request) => Promise<Response>,
  deadlineMs = DRAIN_DEADLINE_MS,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const response = await handler(req);
    if (req.body && !req.bodyUsed) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        // A body that cannot be read must not replace the reply already built.
        readTextWithLimit(req, 0).catch(() => {}),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, deadlineMs);
        }),
      ]);
      clearTimeout(timer);
    }
    return response;
  };
}
