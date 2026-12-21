import { assertEquals } from "jsr:@std/assert@1";
import { enquirySource, parseEnquiry } from "./enquiry.ts";

const good = { company: " Kigali  Books ", contact_name: "Ann", email: " Ann@Example.com ", kind: "brand" };
const parse = (over: Record<string, unknown> = {}) => parseEnquiry(JSON.stringify({ ...good, ...over }));

Deno.test("an enquiry with only the required answers is normalised", () => {
  assertEquals(parse(), {
    kind: "ok",
    enquiry: {
      company: "Kigali Books", contactName: "Ann", email: "ann@example.com", kind: "brand",
      phone: null, website: null, wantsPricing: false, message: null,
    },
  });
});

Deno.test("a pricing request, phone and message are kept", () => {
  const r = parse({ wants_pricing: "yes", phone: "+250 788 000 000", message: "Hello\nthere" });
  assertEquals(r.kind === "ok" && [r.enquiry.wantsPricing, r.enquiry.phone, r.enquiry.message], [true, "+250 788 000 000", "Hello\nthere"]);
});

Deno.test("each bad answer names its field", () => {
  assertEquals(parse({ company: "x" }), { kind: "invalid", field: "company" });
  assertEquals(parse({ contact_name: "" }), { kind: "invalid", field: "contact_name" });
  assertEquals(parse({ email: "a@b" }), { kind: "invalid", field: "email" });
  assertEquals(parse({ phone: "call me" }), { kind: "invalid", field: "phone" });
  assertEquals(parse({ kind: "bank" }), { kind: "invalid", field: "kind" });
  assertEquals(parse({ message: "a".repeat(1501) }), { kind: "invalid", field: "message" });
  assertEquals(parseEnquiry("[]"), { kind: "invalid", field: "body" });
  assertEquals(parseEnquiry("{"), { kind: "invalid", field: "body" });
});

Deno.test("a line break cannot reach a one-line field", () => {
  const r = parse({ company: "Acme\r\nBcc: x@y.z" });
  assertEquals(r.kind === "ok" && r.enquiry.company, "Acme Bcc: x@y.z");
});

Deno.test("a filled trap field is a bot", () => {
  assertEquals(parse({ fax_number: "1" }), { kind: "bot" });
});

Deno.test("only our own sites may post, and each is labelled", () => {
  assertEquals(enquirySource("https://www.oneledger.me"), "oneledger");
  assertEquals(enquirySource("https://www.cybersafehills.com"), "cybersafehills");
  assertEquals(enquirySource("https://evil.example"), null);
  assertEquals(enquirySource(null), null);
  assertEquals(enquirySource("http://localhost:4321", "http://localhost:4321/"), "oneledger");
});
