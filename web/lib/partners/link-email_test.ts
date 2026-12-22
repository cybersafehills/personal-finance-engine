import { assert, assertEquals } from "jsr:@std/assert@1";
import { renderEmail, renderText } from "../email/layout.ts";
import { LINK_EMAIL_ADDRESS, LINK_TOKEN, linkEmail } from "./link-email.ts";

const url = `https://app.oneledger.me/advertiser/${"a".repeat(43)}`;
const render = (over = {}) => {
  const e = linkEmail({ advertiser: "Kigali Books", contact: "Ann", url, expiresAt: "2027-01-20T10:00:00Z", ...over });
  return { e, html: renderEmail({ ...e, assetBase: "" }), text: renderText(e.heading, e.blocks, e.reason) };
};

Deno.test("the link email carries the link, the name and the last day, in both versions", () => {
  const { html, text } = render();
  for (const body of [html, text]) for (const part of [url, "Kigali Books", "Hello Ann,", "20 January 2027"]) assert(body.includes(part), part);
});

Deno.test("a name with markup stays text", () => {
  const { html } = render({ advertiser: "<img src=x>", contact: "<b>A</b>" });
  assert(!html.includes("<img src=x>") && !html.includes("<b>A</b>"));
});

Deno.test("no name is greeted when it is not known", () => {
  assert(render({ contact: null }).text.includes("Hello,"));
});

Deno.test("tokens and addresses are checked", () => {
  assertEquals([LINK_TOKEN.test("a".repeat(43)), LINK_TOKEN.test("../x"), LINK_EMAIL_ADDRESS.test("a@b.co"), LINK_EMAIL_ADDRESS.test("a@b.co,c@d.co")], [true, false, true, false]);
});
