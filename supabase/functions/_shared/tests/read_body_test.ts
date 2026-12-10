import { assertEquals } from "jsr:@std/assert@1";

import { readTextWithLimit, withBodyDrained } from "../read-body.ts";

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

Deno.test("readTextWithLimit: rejects on declared length alone", async () => {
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

/** A pull-based body that records how much of it the reader actually took. */
function tracked(chunkBytes: number, chunks: number, declared?: number) {
  const state = { pulled: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled === chunks) return controller.close();
      state.pulled++;
      controller.enqueue(new Uint8Array(chunkBytes));
    },
    cancel() {
      state.cancelled = true;
    },
  });
  const headers: HeadersInit = declared === undefined
    ? {}
    : { "content-length": String(declared) };
  const req = new Request("http://local.test", {
    method: "POST",
    headers,
    body,
  });
  return { req, state };
}

// Answering before the upload is read can leave the caller with no response.
Deno.test("readTextWithLimit: reads an oversized body to the end before refusing", async () => {
  for (const declared of [100_000, undefined]) {
    const { req, state } = tracked(10_000, 10, declared);
    assertEquals(await readTextWithLimit(req, 64 * 1024), null);
    assertEquals(state, { pulled: 10, cancelled: false });
  }
});

Deno.test("readTextWithLimit: stops draining a body far over the limit", async () => {
  const { req, state } = tracked(256 * 1024, 1000);
  assertEquals(await readTextWithLimit(req, 64 * 1024), null);
  assertEquals(state.cancelled, true);
  assertEquals(state.pulled < 10, true);
});

Deno.test("withBodyDrained: takes in an unread body before replying", async () => {
  const { req, state } = tracked(10_000, 5);
  const handler = withBodyDrained(() =>
    Promise.resolve(new Response("no", { status: 401 }))
  );
  assertEquals((await handler(req)).status, 401);
  assertEquals(state, { pulled: 5, cancelled: false });
});

Deno.test("withBodyDrained: leaves a body the handler already read", async () => {
  const handler = withBodyDrained(async (req) =>
    new Response(await req.text())
  );
  const req = new Request("http://local.test", { method: "POST", body: "hi" });
  assertEquals(await (await handler(req)).text(), "hi");
});

Deno.test("withBodyDrained: keeps the reply when the body errors", async () => {
  const body = new ReadableStream({
    pull() {
      throw new Error("connection reset");
    },
  });
  const handler = withBodyDrained(() =>
    Promise.resolve(new Response("no", { status: 401 }))
  );
  const req = new Request("http://local.test", { method: "POST", body });
  assertEquals((await handler(req)).status, 401);
});

Deno.test("withBodyDrained: replies when the sender never finishes", async () => {
  const body = new ReadableStream({ pull: () => new Promise<void>(() => {}) });
  const handler = withBodyDrained(
    () => Promise.resolve(new Response("no", { status: 401 })),
    20,
  );
  const req = new Request("http://local.test", { method: "POST", body });
  assertEquals((await handler(req)).status, 401);
});
