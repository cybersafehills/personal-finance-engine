import { assertEquals } from "jsr:@std/assert@1";

import { appVersionPolicy, parseMobilePlatform } from "./mobile-app-version.ts";

Deno.test("nothing set means no prompt", () => {
  assertEquals(appVersionPolicy("ios", {}), { platform: "ios", minBuild: null, latestBuild: null, storeUrl: null });
});

Deno.test("reads each platform's own variables", () => {
  const env = {
    MOBILE_IOS_MIN_BUILD: "2",
    MOBILE_IOS_LATEST_BUILD: "5",
    MOBILE_IOS_STORE_URL: "https://apps.apple.com/app/id6846672560",
    MOBILE_ANDROID_LATEST_BUILD: " 12 ",
    MOBILE_ANDROID_STORE_URL: "https://play.google.com/store/apps/details?id=me.oneledger.companion",
  };
  assertEquals(appVersionPolicy("ios", env), {
    platform: "ios",
    minBuild: 2,
    latestBuild: 5,
    storeUrl: "https://apps.apple.com/app/id6846672560",
  });
  assertEquals(appVersionPolicy("android", env), {
    platform: "android",
    minBuild: null,
    latestBuild: 12,
    storeUrl: "https://play.google.com/store/apps/details?id=me.oneledger.companion",
  });
});

Deno.test("latest is never below the minimum", () => {
  assertEquals(appVersionPolicy("android", { MOBILE_ANDROID_MIN_BUILD: "9", MOBILE_ANDROID_LATEST_BUILD: "4" }).latestBuild, 9);
  assertEquals(appVersionPolicy("android", { MOBILE_ANDROID_MIN_BUILD: "9" }).latestBuild, 9);
});

Deno.test("malformed values are ignored", () => {
  for (const bad of ["", "0", "-3", "1.5", "abc", "12a", "9999999999"]) {
    assertEquals(appVersionPolicy("ios", { MOBILE_IOS_MIN_BUILD: bad }).minBuild, null, bad);
  }
  for (const bad of ["http://apps.apple.com/app/id1", "javascript:alert(1)", "not a url"]) {
    assertEquals(appVersionPolicy("ios", { MOBILE_IOS_STORE_URL: bad }).storeUrl, null, bad);
  }
});

Deno.test("only ios and android are platforms", () => {
  assertEquals(parseMobilePlatform("ios"), "ios");
  assertEquals(parseMobilePlatform("android"), "android");
  assertEquals(parseMobilePlatform("web"), null);
  assertEquals(parseMobilePlatform(null), null);
});
