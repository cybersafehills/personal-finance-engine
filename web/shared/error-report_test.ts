import { assert, assertEquals } from "jsr:@std/assert@1";
import { codeLocation, errorIntegrations, scrubErrorEvent } from "./error-report.ts";

const event = {
  event_id: "a".repeat(32),
  timestamp: 1,
  platform: "javascript",
  release: "abc",
  message: "SECRET",
  transaction: "/r/SECRET",
  server_name: "SECRET",
  user: { id: "SECRET", email: "SECRET", ip_address: "SECRET" },
  request: { url: "https://app.oneledger.me/r/SECRET", headers: { cookie: "SECRET" } },
  breadcrumbs: [{ message: "SECRET" }],
  extra: { body: "SECRET" },
  fingerprint: ["SECRET"],
  tags: { route: "/r/[token]", workspace: "SECRET" },
  contexts: { os: { name: "iOS", version: "27", kernel: "SECRET" }, device: { model: "iPhone", name: "SECRET" }, state: { a: "SECRET" } },
  sdk: { name: "x", version: "1", packages: ["SECRET"] },
  exception: {
    values: [{
      type: "TypeError",
      value: "Sent 5,000 RWF to SECRET",
      mechanism: { type: "generic", handled: false, data: { url: "SECRET" } },
      stacktrace: {
        frames: [
          { filename: "https://app.oneledger.me/r/SECRET", abs_path: "https://app.oneledger.me/r/SECRET", lineno: 1, vars: { name: "SECRET" }, context_line: "SECRET" },
          { filename: "https://app.oneledger.me/_next/static/chunks/a.js?token=SECRET", function: "pay", lineno: 3, colno: 9, in_app: true },
        ],
      },
    }],
  },
};

Deno.test("a report keeps where the error happened and nothing about the person", () => {
  const out = scrubErrorEvent(event)!;
  assert(!JSON.stringify(out).includes("SECRET"), JSON.stringify(out));
  const [value] = out.exception.values;
  assertEquals(value.type, "TypeError");
  assertEquals(value.stacktrace.frames[1], {
    function: "pay", lineno: 3, colno: 9, in_app: true,
    filename: "https://app.oneledger.me/_next/static/chunks/a.js",
  });
  assertEquals(out.tags, { route: "/r/[token]" } as unknown as typeof event.tags);
});

Deno.test("an error whose name is really a sentence is reported as Error", () => {
  for (const type of ["Paid 5,000 to Aline!", "Sent 5000 RWF to Jane"]) {
    const out = scrubErrorEvent({ exception: { values: [{ type, value: "x" }] } })!;
    assertEquals(out.exception.values[0].type, "Error");
  }
});

Deno.test("anything that is not an error is not sent", () => {
  assertEquals(scrubErrorEvent({ message: "hello" }), null);
  assertEquals(scrubErrorEvent({ type: "transaction" }), null);
});

Deno.test("only code files count as a location", () => {
  assertEquals(codeLocation("https://x.test/join/abc123"), undefined);
  assertEquals(codeLocation("app:///main.jsbundle"), "app:///main.jsbundle");
  assertEquals(codeLocation("node:internal/process"), "node:internal/process");
});

Deno.test("breadcrumbs, sessions and request data are never collected", () => {
  const names = ["Breadcrumbs", "BrowserSession", "HttpContext", "RequestData", "GlobalHandlers"];
  assertEquals(errorIntegrations(names.map((name) => ({ name }))), [{ name: "GlobalHandlers" }]);
});
