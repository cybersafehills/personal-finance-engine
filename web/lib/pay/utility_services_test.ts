import { assertEquals } from "jsr:@std/assert@1";
import {
  matchUtilityCode,
  normalizeUtilityId,
  payableNetworks,
  type UtilityCode,
  utilitySlots,
} from "../../shared/utility-services.ts";

const param = (key: string, kind: string) => ({ key, kind, required: true, format_regex: null, min_length: null, max_length: null });
const code = (over: Partial<UtilityCode> & { provider?: UtilityCode["provider"] } = {}): UtilityCode => ({
  id: "water-1",
  intent: "pay_water",
  state: "published",
  effective_to: null,
  // Made up: no real code belongs in a test.
  ussd_template: "*999*{ref}*{amount}#",
  accepts_parameters: true,
  supported_networks: ["mtn"],
  provider: { slug: "wasac", display_name: "WASAC" },
  parameters: [param("ref", "billing_id"), param("amount", "amount")],
  ...over,
});
const water = { service: "pay_water", provider: "wasac", network: "mtn" } as const;
const kind = (codes: UtilityCode[], want: Parameters<typeof matchUtilityCode>[1] = water) => matchUtilityCode(codes, want).kind;

Deno.test("the published code for the service, company and network is found", () => {
  const match = matchUtilityCode([code()], water);
  assertEquals(match.kind === "found" && [match.code.id, match.use], ["water-1", { idKey: "ref", amountKey: "amount" }]);
});

Deno.test("nothing published, held or out of its dates is not available", () => {
  assertEquals(kind([]), "none");
  for (const state of ["draft", "temporarily_unavailable", "deprecated"]) assertEquals(kind([code({ state })]), "none");
  assertEquals(kind([code({ effective_to: "2020-01-01T00:00:00Z" })]), "none");
  assertEquals(kind([code({ effective_from: "2999-01-01T00:00:00Z" })]), "none");
});

Deno.test("another company's code is never used", () => {
  const canal = code({ intent: "pay_tv", provider: { slug: "canal-plus-rwanda", display_name: "CANAL+" } });
  assertEquals(kind([canal], { service: "pay_tv", provider: "startimes-rwanda", network: "mtn" }), "none");
  // Filed under MTN, a TV code doesn't say whose TV it pays.
  const vague = code({ intent: "pay_tv", provider: { slug: "mtn-rwanda", display_name: "MTN Rwanda" } });
  assertEquals(kind([vague], { service: "pay_tv", provider: "canal-plus-rwanda", network: "mtn" }), "none");
  assertEquals(utilitySlots([vague]).some((s) => s.service === "pay_tv" && s.provider === "mtn-rwanda"), false);
});

Deno.test("a code for the other network is never used", () => {
  assertEquals(kind([code()], { ...water, network: "airtel" }), "none");
  assertEquals(kind([code({ supported_networks: [] })]), "none");
  assertEquals(kind([code()], { ...water, network: null }), "none");
  assertEquals(payableNetworks([code()], water), ["mtn"]);
});

Deno.test("two codes that both fit are ambiguous, so neither is used", () => {
  assertEquals(kind([code(), code({ id: "water-2" })]), "ambiguous");
  assertEquals(kind([code(), code({ id: "water-2", provider: { slug: "mtn-rwanda", display_name: "MTN Rwanda" } })]), "ambiguous");
  // One per network is not a clash.
  assertEquals(kind([code(), code({ id: "water-2", supported_networks: ["airtel"] })]), "found");
});

Deno.test("electricity and water are found whoever the code is filed under", () => {
  const power = code({ intent: "buy_electricity", provider: { slug: "mtn-rwanda", display_name: "MTN Rwanda" }, parameters: [param("ref", "meter_number"), param("amount", "amount")] });
  const want = { service: "buy_electricity", provider: "reg", network: "mtn" } as const;
  assertEquals(kind([power], want), "found");
  assertEquals(kind([{ ...power, provider: { slug: "eucl", display_name: "EUCL" } }], want), "found");
  assertEquals(kind([{ ...power, supported_networks: ["mtn", "airtel"] }], { ...want, network: "airtel" }), "found");
  assertEquals(kind([power], { ...want, network: "airtel" }), "none");
  assertEquals(utilitySlots([power]).length, utilitySlots([]).length);
});

Deno.test("a company staff added by name fills its own slot, not a second one", () => {
  const box = code({ intent: "pay_internet_prepaid", provider: { slug: "canalbox", display_name: "Canalbox Rwanda" } });
  assertEquals(kind([box], { service: "pay_internet_prepaid", provider: "canalbox-rwanda", network: "mtn" }), "found");
  assertEquals(kind([box], { service: "pay_internet_prepaid", provider: "mtn-rwanda", network: "mtn" }), "none");
  assertEquals(utilitySlots([box]).length, utilitySlots([]).length);
});

Deno.test("a code needing anything but one ID and an amount is not used", () => {
  const amountless = matchUtilityCode([code({ ussd_template: "*999*{ref}#", parameters: [param("ref", "account_reference")] })], water);
  assertEquals(amountless.kind === "found" && amountless.use.amountKey, null);
  assertEquals(kind([code({ ussd_template: "*999#", parameters: [], accepts_parameters: false })]), "none");
  assertEquals(kind([code({ ussd_template: "*999*{ref}*{phone}#", parameters: [param("ref", "billing_id"), param("phone", "phone")] })]), "none");
  assertEquals(kind([code({ ussd_template: "*999*{ref}*{unknown}#" })]), "none");
  assertEquals(kind([code({ ussd_template: "*999*{a}*{b}#", parameters: [param("a", "billing_id"), param("b", "meter_number")] })]), "none");
});

Deno.test("a new company appears once it has a code", () => {
  const isp = code({ intent: "pay_internet_postpaid", provider: { slug: "new-isp", display_name: "New ISP" } });
  assertEquals(utilitySlots([isp]).at(-1), { service: "pay_internet_postpaid", provider: "new-isp", name: "New ISP", idLabel: "account" });
  assertEquals(utilitySlots([{ ...isp, state: "draft" }]).length, utilitySlots([]).length);
});

Deno.test("an ID can't rewrite a code", () => {
  assertEquals(normalizeUtilityId("buy_electricity", " 0412 345 6789 "), "04123456789");
  for (const bad of ["12", "123*4", "1234#", "12{3}"]) assertEquals(normalizeUtilityId("pay_water", bad), null);
  assertEquals(normalizeUtilityId("buy_electricity", "ABC1234"), null);
});
