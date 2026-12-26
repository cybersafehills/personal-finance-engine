import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  buildErrorReport,
  parseDsn,
  reportFunctionError,
  stackFrames,
  withErrorReports,
} from "../error-report.ts";

const DSN = "https://abc123@o1.ingest.example.com/42";

Deno.test("only a real https address is used", () => {
  assertEquals(parseDsn(DSN), {
    url: "https://o1.ingest.example.com/api/42/envelope/",
    key: "abc123",
  });
  for (
    const bad of [
      undefined,
      "",
      "nope",
      "http://a@b.c/1",
      "https://b.c/1",
      "https://a@b.c/x",
    ]
  ) {
    assertEquals(parseDsn(bad), null);
  }
});

Deno.test("a report has the kind and place of an error and never its message", () => {
  const report = buildErrorReport(
    new TypeError("Sent 5,000 RWF to\n    at SECRET NAME"),
    "capture",
  );
  const text = JSON.stringify(report);
  assert(!text.includes("SECRET") && !text.includes("5,000"), text);
  assert(text.includes('"TypeError"') && text.includes("function:capture"));
  assert(text.includes("error-report.test.ts"));
});

Deno.test("stack lines are read without their addresses' queries", () => {
  assertEquals(
    stackFrames("Error: x\n    at pay (file:///a/functions/b.ts?k=SECRET:3:9)"),
    [
      {
        function: "pay",
        filename: "file:///a/functions/b.ts",
        lineno: 3,
        colno: 9,
        in_app: true,
      },
    ],
  );
});

Deno.test("nothing is sent without an address, and a failed send is ignored", async () => {
  let sent = 0;
  const send = () => {
    sent++;
    return Promise.reject(new Error("offline"));
  };
  await reportFunctionError(new Error("x"), "capture", "", send);
  assertEquals(sent, 0);
  await reportFunctionError(new Error("x"), "capture", DSN, send);
  assertEquals(sent, 1);
});

Deno.test("the wrapper reports throws and 5xx answers and changes neither", async () => {
  const seen: string[] = [];
  const report = (_: unknown, name: string) => {
    seen.push(name);
    return Promise.resolve();
  };
  const req = () => new Request("https://x.test/?token=SECRET");
  const ok = withErrorReports("a", () => new Response("fine"), report);
  assertEquals(await (await ok(req())).text(), "fine");
  const down = withErrorReports(
    "a",
    () => new Response("no", { status: 503 }),
    report,
  );
  assertEquals((await down(req())).status, 503);
  const broken = withErrorReports(
    "a",
    () => Promise.reject(new Error("boom")),
    report,
  );
  await assertRejects(() => broken(req()), Error, "boom");
  assertEquals(seen, ["a:503", "a"]);
});
