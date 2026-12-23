import { matchUtilityCode, UTILITY_SLOTS, type UtilityCode } from "../../../../../web/shared/utility-services";
import { buildUtilityCode, idsFor, readAmount, readId, toSavedId, usualAmountChange, type SavedIdRow } from "../model";

const code: UtilityCode = {
  id: "c1", intent: "pay_water", state: "published", effective_to: null, accepts_parameters: true, supported_networks: ["mtn"],
  // Made up: no real code belongs in a test.
  ussd_template: "*999*{ref}*{amount}#",
  provider: { slug: "wasac", display_name: "WASAC" },
  parameters: [
    { key: "ref", kind: "billing_id", required: true, format_regex: null, min_length: null, max_length: null },
    { key: "amount", kind: "amount", required: true, format_regex: null, min_length: null, max_length: null },
  ],
};
const row = (over: Partial<SavedIdRow> = {}): SavedIdRow => ({ id: "r1", display_name: "Home", kind: "biller", account_reference: "1234567", bill_service: "pay_water", bill_provider: "wasac", usual_amount: null, is_default: false, ...over });
const slot = (service: string, provider: string) => UTILITY_SLOTS.find((s) => s.service === service && s.provider === provider)!;

it("puts the ID and the amount in the matched code", () => {
  const match = matchUtilityCode([code], { service: "pay_water", provider: "wasac", network: "mtn" });
  if (match.kind !== "found") throw new Error(match.kind);
  expect(buildUtilityCode(match.code, match.use, "1234567", 5000)).toMatchObject({ ok: true, display: "*999*1234567*5000#" });
  expect(buildUtilityCode(match.code, match.use, "12*3", 5000).ok).toBe(false);
  // The code's own rule for the number wins.
  const strict = { ...code, parameters: code.parameters.map((p) => (p.key === "ref" ? { ...p, format_regex: "^[0-9]{9}$" } : p)) };
  expect(buildUtilityCode(strict, match.use, "1234567", 5000).ok).toBe(false);
});

it("shows a meter saved before as Cash Power's, and leaves other payees out", () => {
  const meter = toSavedId(row({ kind: "meter", account_reference: "04123456789", bill_service: null, bill_provider: null, is_default: true }));
  expect(meter).toMatchObject({ service: "buy_electricity", provider: "reg", number: "04123456789", isMain: true });
  expect(toSavedId(row({ bill_service: null, bill_provider: null }))).toBeNull();
  expect(toSavedId(row({ kind: "phone", account_reference: null }))).toBeNull();
  const water = toSavedId(row())!;
  expect(idsFor(slot("buy_electricity", "reg"), [water, meter!])).toEqual([meter]);
  expect(idsFor(slot("pay_tv", "startimes-rwanda"), [water, meter!])).toEqual([]);
});

it("reads numbers the way they are dialled", () => {
  expect(readId(slot("pay_internet_prepaid", "mtn-rwanda"), "+250 788 123 456")).toBe("0788123456");
  expect(readId(slot("pay_internet_prepaid", "mtn-rwanda"), "123")).toBeNull();
  expect(readId(slot("buy_electricity", "reg"), "0412 345 6789")).toBe("04123456789");
  expect(readAmount("5,000")).toBe(5000);
  expect(readAmount("abc")).toBe(0);
});

it("changes the usual amount only on the person's own tick", () => {
  expect(usualAmountChange(null, 9000, 5000)).toBeUndefined();
  expect(usualAmountChange(true, 9000, 5000)).toBe(9000);
  expect(usualAmountChange(true, 5000, 5000)).toBeUndefined();
  expect(usualAmountChange(false, 5000, 5000)).toBeNull();
  expect(usualAmountChange(false, 5000, null)).toBeUndefined();
});
