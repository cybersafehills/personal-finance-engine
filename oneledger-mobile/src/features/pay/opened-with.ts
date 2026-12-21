// What the pay form was opened with. When a link fills anything in (a contact, a
// number, a template, a merchant code, or "Pay now" on a recurring payment's amount
// and payee name), a half-typed payment from earlier must not be restored over it:
// that would put the old receiver beside the new amount.

export type PayNewParams = {
  contact?: string; saved?: string; template?: string; to?: string; name?: string;
  merchantCode?: string; amount?: string;
};

export function openedWithValues(p: PayNewParams): boolean {
  return !!(p.contact || p.to || p.saved || p.template || p.merchantCode || p.amount || p.name);
}
