import { assertEquals } from "jsr:@std/assert@1";

import { readTextWithLimit } from "../read-body.ts";

function streamed(chunks: Uint8Array[]): Request {
  return new Request("http://local.test", {
    method: "POST",
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
  });
}

const encode = (s: string) => new TextEncoder().encode(s);

Deno.test("readTextWithLimit: returns a body at exactly the limit", async () => {
  const req = new Request("http://local.test", {
    method: "POST",
    body: "abcde",
  });
  assertEquals(await readTextWithLimit(req, 5), "abcde");
});

Deno.test("readTextWithLimit: rejects one byte over", async () => {
  const req = new Request("http://local.test", {
    method: "POST",
    body: "abcdef",
  });
  assertEquals(await readTextWithLimit(req, 5), null);
});

Deno.test("readTextWithLimit: rejects on declared length without reading", async () => {
  const req = new Request("http://local.test", {
    method: "POST",
    headers: { "content-length": "1000000" },
    body: "x",
  });
  assertEquals(await readTextWithLimit(req, 10), null);
});

Deno.test("readTextWithLimit: counts a stream that declares no length", async () => {
  const req = streamed([encode("aaaa"), encode("bbbb"), encode("cccc")]);
  assertEquals(await readTextWithLimit(req, 10), null);
});

Deno.test("readTextWithLimit: limits bytes, not characters", async () => {
  // Three characters, nine bytes.
  const req = streamed([encode("€€€")]);
  assertEquals(await readTextWithLimit(req, 8), null);
});

Deno.test("readTextWithLimit: joins a character split across chunks", async () => {
  const bytes = encode("a€b");
  const req = streamed([bytes.slice(0, 2), bytes.slice(2)]);
  assertEquals(await readTextWithLimit(req, 100), "a€b");
});

Deno.test("readTextWithLimit: an absent body is empty", async () => {
  assertEquals(
    await readTextWithLimit(new Request("http://local.test"), 10),
    "",
  );
});
