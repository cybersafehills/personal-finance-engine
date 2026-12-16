import type { ImageSourcePropType } from "react-native";

import type { QuickContact } from "./quick-contacts";

// Drawn pictures shown for payees: a person for a number, a shop for a merchant
// code. They are bundled with the app and say nothing about the real payee.
const PEOPLE: ImageSourcePropType[] = [
  require("../../../assets/payees/person-1.png"),
  require("../../../assets/payees/person-2.png"),
  require("../../../assets/payees/person-3.png"),
  require("../../../assets/payees/person-4.png"),
  require("../../../assets/payees/person-5.png"),
  require("../../../assets/payees/person-6.png"),
  require("../../../assets/payees/person-7.png"),
  require("../../../assets/payees/person-8.png"),
];
const SHOPS: ImageSourcePropType[] = [
  require("../../../assets/payees/shop-1.png"),
  require("../../../assets/payees/shop-2.png"),
  require("../../../assets/payees/shop-3.png"),
];

/** Which picture a payee gets. The same payee keeps it from one screen to the next. */
export function payeeImageIndex(key: string, count: number): number {
  let n = 0;
  for (const c of key) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n % count;
}

export function payeeImage(contact: Pick<QuickContact, "key" | "kind">): ImageSourcePropType {
  const set = contact.kind === "pay_merchant" ? SHOPS : PEOPLE;
  return set[payeeImageIndex(contact.key, set.length)];
}
