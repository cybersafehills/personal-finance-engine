import type { ImageSourcePropType } from "react-native";

import type { InstitutionKey } from "../../../../web/shared/institutions";

// One literal require per logo, because the bundler cannot follow a computed
// path. Artwork: scripts/generate-provider-logos.mjs.
export const PROVIDER_LOGOS: Record<InstitutionKey, ImageSourcePropType> = {
  mtn_momo: require("../../../assets/providers/mtn_momo.png"),
  airtel_money: require("../../../assets/providers/airtel_money.png"),
  "mtn-rwanda": require("../../../assets/providers/mtn-rwanda.png"),
  "airtel-rwanda": require("../../../assets/providers/airtel-rwanda.png"),
  "bank-of-kigali": require("../../../assets/providers/bank-of-kigali.png"),
  "bpr-bank": require("../../../assets/providers/bpr-bank.png"),
  "equity-bank-rwanda": require("../../../assets/providers/equity-bank-rwanda.png"),
  "im-bank-rwanda": require("../../../assets/providers/im-bank-rwanda.png"),
  "ecobank-rwanda": require("../../../assets/providers/ecobank-rwanda.png"),
  "access-bank-rwanda": require("../../../assets/providers/access-bank-rwanda.png"),
  "gt-bank-rwanda": require("../../../assets/providers/gt-bank-rwanda.png"),
  "bank-of-africa-rwanda": require("../../../assets/providers/bank-of-africa-rwanda.png"),
  "ncba-bank-rwanda": require("../../../assets/providers/ncba-bank-rwanda.png"),
  "ab-bank-rwanda": require("../../../assets/providers/ab-bank-rwanda.png"),
  "umwalimu-sacco": require("../../../assets/providers/umwalimu-sacco.png"),
  "zigama-css": require("../../../assets/providers/zigama-css.png"),
  "copedu-trust": require("../../../assets/providers/copedu-trust.png"),
  "lolc-unguka": require("../../../assets/providers/lolc-unguka.png"),
  "letshego-rwanda": require("../../../assets/providers/letshego-rwanda.png"),
  "chipper-cash": require("../../../assets/providers/chipper-cash.png"),
  mvend: require("../../../assets/providers/mvend.png"),
  "jali-finance": require("../../../assets/providers/jali-finance.png"),
  irembo: require("../../../assets/providers/irembo.png"),
  rra: require("../../../assets/providers/rra.png"),
};
