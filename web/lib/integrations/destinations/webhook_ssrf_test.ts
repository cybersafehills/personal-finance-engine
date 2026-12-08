import { assertEquals } from "jsr:@std/assert@1";

import { isSafeWebhookUrl } from "./webhook.ts";

Deno.test("isSafeWebhookUrl: refuses private and loopback spellings", () => {
  for (
    const url of [
      "https://localhost./hook",
      "https://api.localhost/hook",
      "https://service.internal./hook",
      "https://100.64.0.1/hook",
      "https://100.127.255.254/hook",
      "https://[::1]/hook",
      "https://[::]/hook",
      "https://[fd12:3456::1]/hook",
      "https://[fc00::1]/hook",
      "https://[fe90::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://[::ffff:169.254.169.254]/hook",
    ]
  ) {
    assertEquals(isSafeWebhookUrl(url).ok, false, url);
  }
});

Deno.test("isSafeWebhookUrl: still allows public hosts", () => {
  for (
    const url of [
      "https://example.com/hook",
      "https://fd-payments.example.com/hook",
      "https://100.63.0.1/hook",
      "https://100.128.0.1/hook",
      "https://[2606:4700:4700::1111]/hook",
    ]
  ) {
    assertEquals(isSafeWebhookUrl(url).ok, true, url);
  }
});
