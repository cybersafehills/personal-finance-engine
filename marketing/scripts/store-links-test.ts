import assert from "node:assert/strict";
import { verifiedStoreUrl } from "../src/data/store-links.ts";
assert.equal(verifiedStoreUrl("", "ios"), undefined);
assert.equal(verifiedStoreUrl(undefined, "android"), undefined);
assert.equal(verifiedStoreUrl("https://apps.apple.com/us/app/oneledger/id1234567890", "ios"), "https://apps.apple.com/us/app/oneledger/id1234567890");
assert.equal(verifiedStoreUrl("https://play.google.com/store/apps/details?id=me.oneledger.app", "android"), "https://play.google.com/store/apps/details?id=me.oneledger.app");
for (const [url,store] of [
  ["https://apps.apple.com", "ios"],
  ["https://apps.apple.com.invalid/app/id123", "ios"],
  ["http://apps.apple.com/app/id123", "ios"],
  ["https://play.google.com/store/apps", "android"],
  ["https://play.google.com/store/apps/details?id=", "android"],
  ["https://elsewhere.invalid/store/apps/details?id=me.oneledger.app", "android"],
] as const) assert.throws(() => verifiedStoreUrl(url,store));
console.log("store product URL checks passed");
