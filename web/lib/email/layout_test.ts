import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { esc, renderEmail, renderText } from "./layout.ts";
import { ASSET_BASE, AUTH_TEMPLATES, IN_APP, templateFile } from "./auth-templates.ts";

const base = {
  preheader: "Pre",
  heading: "Hello",
  blocks: [{ type: "p", html: "Body" }] as never,
  reason: "Because.",
  assetBase: "https://www.oneledger.me",
};

Deno.test("esc: neutralises markup from people", () => {
  assertEquals(
    esc(`<b>"A" & 'B'</b>`),
    "&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;",
  );
});

Deno.test("layout: logo, dark-mode logo, preheader and footer are always there", () => {
  const html = renderEmail(base);
  assertStringIncludes(
    html,
    "https://www.oneledger.me/brand/oneledger/email/v2/logo.png",
  );
  assertStringIncludes(html, 'content="light only"');
  assert(
    !html.includes("prefers-color-scheme"),
    "one light look, no dark variant",
  );
  assertStringIncludes(html, "Pre");
  assertStringIncludes(html, "Because.");
  assert(html.startsWith("<!doctype html>"));
});

Deno.test("layout: a heading with markup cannot break out", () => {
  assert(
    !renderEmail({ ...base, heading: "<script>x</script>" }).includes(
      "<script>x</script>",
    ),
  );
});

Deno.test("layout: code block and button render", () => {
  const html = renderEmail({
    ...base,
    blocks: [
      { type: "code", code: "12345678", hint: "One hour" },
      { type: "button", label: "Go", href: "https://x.test/a?b=1&amp;c=2" },
    ],
  });
  assertStringIncludes(html, "12345678");
  assertStringIncludes(html, 'href="https://x.test/a?b=1&amp;c=2"');
  assertStringIncludes(html, "border-radius:999px");
});

Deno.test("text version carries the links and the code", () => {
  const text = renderText("Hi", [
    { type: "code", code: "12345678" },
    { type: "button", label: "Go", href: "https://x.test" },
    { type: "p", html: 'See <a href="https://y.test">this</a>' },
  ], "Because.");
  assertStringIncludes(text, "12345678");
  assertStringIncludes(text, "Go: https://x.test");
  assertStringIncludes(text, "this (https://y.test)");
});

Deno.test("auth templates: each one carries its Supabase placeholders", () => {
  const html = Object.fromEntries(
    AUTH_TEMPLATES.map((t) => [t.key, renderEmail(t.build(ASSET_BASE))]),
  );
  assertStringIncludes(html.confirmation, "{{ .Token }}");
  assertStringIncludes(html.confirmation, "{{ .TokenHash }}");
  assertStringIncludes(html.magic_link, "{{ .Token }}");
  assertStringIncludes(html.reauthentication, "{{ .Token }}");
  for (const key of ["invite", "magic_link", "recovery", "email_change"]) {
    assertStringIncludes(html[key], "{{ .ConfirmationURL }}");
  }
  assertStringIncludes(html.email_change, "{{ .NewEmail }}");
  for (const page of Object.values(html)) {
    assertStringIncludes(
      page,
      "https://app.oneledger.me/brand/oneledger/email/v2/logo.png",
    );
  }
});

Deno.test("auth templates: Fold only on confirm-your-email and the invitation", () => {
  const html = Object.fromEntries(
    AUTH_TEMPLATES.map((t) => [t.key, renderEmail(t.build(ASSET_BASE))]),
  );
  assertStringIncludes(
    html.confirmation,
    "https://app.oneledger.me/brand/oneledger/fold/v1/email-confirm-email.png",
  );
  assertStringIncludes(
    html.invite,
    "https://app.oneledger.me/brand/oneledger/fold/v1/email-invitation.png",
  );
  for (
    const key of ["magic_link", "recovery", "email_change", "reauthentication"]
  ) {
    assert(
      !html[key].includes("/fold/"),
      `${key} is a security email and stays plain`,
    );
  }
});

Deno.test("layout: a mascot sits beside the heading, with empty alt text", () => {
  const html = renderEmail({
    ...base,
    mascot: { src: "https://www.oneledger.me/m.png", width: 72, height: 120 },
  });
  assertStringIncludes(
    html,
    'src="https://www.oneledger.me/m.png" width="72" height="120" alt=""',
  );
});

Deno.test("auth templates: the reset email has a code for the app and the link for the website, never both", () => {
  const recovery = AUTH_TEMPLATES.find((t) => t.key === "recovery")!;
  for (const app of [recovery.inApp!.build(ASSET_BASE), recovery.inApp!.buildFr(ASSET_BASE)]) {
    const html = renderEmail(app);
    assertStringIncludes(html, "{{ .Token }}");
    assert(!html.includes("{{ .ConfirmationURL }}"), "the link would use up the code");
  }
  const file = templateFile(recovery, renderEmail);
  assertEquals(file.split(`{{ if ${IN_APP} }}`).length - 1, 2);
  assertEquals(file.match(/\{\{ (if|else|end)\b/g)?.length, 9);
  // The others have one version each.
  for (const t of AUTH_TEMPLATES) if (t !== recovery) assert(!t.inApp);
});

Deno.test("auth templates: the confirmation link keeps the existing token_hash route", () => {
  const confirmation = AUTH_TEMPLATES.find((t) => t.key === "confirmation")!;
  assertStringIncludes(
    renderEmail(confirmation.build(ASSET_BASE)),
    "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=email",
  );
});

Deno.test("auth templates: pictures come from the app host, the footer link from the site", () => {
  for (const t of AUTH_TEMPLATES) {
    const html = renderEmail(t.build(ASSET_BASE));
    assert(
      !html.includes("{{ .SiteURL }}/brand"),
      `${t.key} must not load pictures from the marketing host`,
    );
    assertStringIncludes(html, 'href="{{ .SiteURL }}"');
  }
});

Deno.test("layout: no template code leaks into the page (a stray `esc(` once showed in every email)", () => {
  for (
    const html of [
      renderEmail(base),
      renderEmail({
        ...base,
        mascot: {
          src: "https://www.oneledger.me/m.png",
          width: 72,
          height: 120,
        },
      }),
      ...AUTH_TEMPLATES.map((t) => renderEmail(t.build(ASSET_BASE))),
    ]
  ) {
    const visible = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(
      /<[^>]*>/g,
      " ",
    );
    assert(
      !/esc\(|\$\{|o\.heading/.test(visible),
      "template code leaked into visible text",
    );
  }
});

Deno.test("layout: white page, black pill button, no cream", () => {
  const html = renderEmail({
    ...base,
    blocks: [{ type: "button", label: "Go", href: "https://x.test" }],
  });
  assertStringIncludes(html, 'bgcolor="#ffffff"');
  assertStringIncludes(html, 'bgcolor="#121212"');
  assert(!/#f3efe6|#f4efe6/i.test(html));
});

Deno.test("layout: with pictures blocked, the logo's name reads as a dark, bold wordmark", () => {
  const html = renderEmail(base);
  const logo = html.match(/<img [^>]*alt="OneLedger"[^>]*>/)?.[0] ?? "";
  assertStringIncludes(logo, "font:700 22px/31px");
  assertStringIncludes(logo, "color:#121212");
});
