import { assertEquals } from "jsr:@std/assert@1";
import {
  allowBillReading,
  BILL_READING_CONSENT_KEY,
  pickReadableBills,
} from "./reading-consent.ts";

const yes = { [BILL_READING_CONSENT_KEY]: "2026-12-22T10:00:00Z" };

Deno.test("no recorded consent means no outside AI service, whatever the switches say", () => {
  for (const provider of ["anthropic", "openai"] as const) {
    for (
      const metadata of [
        undefined,
        null,
        {},
        { [BILL_READING_CONSENT_KEY]: true },
        { [BILL_READING_CONSENT_KEY]: "" },
        { [BILL_READING_CONSENT_KEY]: "yes" },
      ]
    ) {
      assertEquals(allowBillReading(provider, metadata), null);
    }
    assertEquals(allowBillReading(provider, yes) !== null, true);
  }
});

Deno.test("the mock provider sends nothing, so it needs no consent", () => {
  assertEquals(allowBillReading("mock", null) !== null, true);
});

Deno.test("only bills of people who agreed are picked, and the others do not block them", async () => {
  const docs = [
    { id: "1", created_by: "no" },
    { id: "2", created_by: null },
    { id: "3", created_by: "broken" },
    { id: "4", created_by: "yes" },
    { id: "5", created_by: "no" },
    { id: "6", created_by: "yes" },
    { id: "7", created_by: "yes" },
  ];
  const asked: string[] = [];
  const picked = await pickReadableBills(docs, 2, "anthropic", (id) => {
    asked.push(id);
    if (id === "broken") return Promise.reject(new Error("down"));
    return Promise.resolve(id === "yes" ? yes : {});
  });
  assertEquals(picked.map((p) => p.doc.id), ["4", "6"]);
  assertEquals(asked, ["no", "broken", "yes"]);
});
