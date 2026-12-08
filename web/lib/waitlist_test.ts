import { assertEquals } from "jsr:@std/assert@1";
import { allowedWaitlistOrigin, parseWaitlist } from "./waitlist.ts";

const good = {
  email: "  Person@Example.com ",
  heard_from: "threads",
  main_goal: "savings",
  phone: "iphone",
};
const parse = (over: Record<string, unknown> = {}) => parseWaitlist(JSON.stringify({ ...good, ...over }));

Deno.test("a complete sign-up is normalised", () => {
  assertEquals(parse({ campaign: "Insta_Bio" }), {
    kind: "ok",
    signup: {
      email: "person@example.com",
      heardFrom: "threads",
      mainGoal: "savings",
      phone: "iphone",
      campaign: "insta_bio",
    },
  });
});

Deno.test("each answer is required and closed", () => {
  assertEquals(parse({ email: "a b@c.com" }), { kind: "invalid", field: "email" });
  assertEquals(parse({ heard_from: "radio" }), { kind: "invalid", field: "heard_from" });
  assertEquals(parse({ main_goal: undefined }), { kind: "invalid", field: "main_goal" });
  assertEquals(parse({ phone: 3 }), { kind: "invalid", field: "phone" });
  assertEquals(parseWaitlist("[]"), { kind: "invalid", field: "body" });
  assertEquals(parseWaitlist("not json"), { kind: "invalid", field: "body" });
});

Deno.test("a filled honeypot is a bot; a bad link tag is dropped", () => {
  assertEquals(parse({ fax_number: "123" }), { kind: "bot" });
  const r = parse({ campaign: "<script>" });
  assertEquals(r.kind === "ok" && r.signup.campaign, null);
});

Deno.test("only the marketing origins, plus configured ones, may post", () => {
  assertEquals(allowedWaitlistOrigin("https://www.oneledger.me", undefined), "https://www.oneledger.me");
  assertEquals(allowedWaitlistOrigin("https://evil.example", undefined), null);
  assertEquals(allowedWaitlistOrigin(null, undefined), null);
  assertEquals(allowedWaitlistOrigin("http://localhost:4321", "http://localhost:4321/"), "http://localhost:4321");
});
