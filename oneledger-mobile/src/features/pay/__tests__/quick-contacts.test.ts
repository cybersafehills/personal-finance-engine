import { mergeQuickContacts } from "../quick-contacts";

const sent = (ref: string | null, name: string | null, type = "send_money") => ({ transaction_type: type, counterparty_reference: ref, counterparty_name: name });
const saved = (over: Record<string, unknown>) => ({ id: "s", name: "Mum", kind: "phone", msisdn: "250781234567", merchantCode: null, accountReference: null, trusted: true, relationship: null, ...over });

it("lists recent payees first, once each, using the saved name for a saved number", () => {
  const list = mergeQuickContacts(
    [sent("0788000111", "Anselme MVUKIYEHE"), sent("0788000111", "Anselme MVUKIYEHE"), sent("0781234567", "CLAIRE U")],
    [saved({}), saved({ name: "Shop", kind: "merchant", msisdn: null, merchantCode: "445566", trusted: false })],
  );
  expect(list.map((c) => [c.name, c.number])).toEqual([
    ["Anselme Mvukiyehe", "078 800 0111"],
    ["Mum", "078 123 4567"],
    ["Shop", "445566"],
  ]);
});

it("leaves out anyone without a payable number: masked references, other payment types, bank accounts", () => {
  expect(mergeQuickContacts(
    [sent("*********567", "Masked"), sent(null, "Nameless"), sent("0788000111", "Airtime", "airtime")],
    [saved({ kind: "other", msisdn: null })],
  )).toEqual([]);
});
