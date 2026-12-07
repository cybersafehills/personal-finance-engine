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
