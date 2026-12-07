// Bounded request-body reader for the public (verify_jwt = false) functions.
// `req.json()` / `req.text()` buffer whatever the caller sends; this stops at
// `maxBytes` instead. Content-Length is only a shortcut - it can be absent or
// wrong - so the stream is counted as it arrives.

/** The body as text, or null when it is larger than `maxBytes`. */
export async function readTextWithLimit(
  req: Request,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await req.body?.cancel();
    return null;
  }
  if (!req.body) return "";

  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
