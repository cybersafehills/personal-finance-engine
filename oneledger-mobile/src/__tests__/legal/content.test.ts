import * as content from "@/features/legal/content";

const { build } = require("../../../scripts/legal-content");

// Fails when a web legal page changes: run `node scripts/legal-content.js`.
test("the in-app legal text matches the website's pages", () => {
  const web = build();
  expect(content.PRIVACY_POLICY).toEqual(web.PRIVACY_POLICY);
  expect(content.PRIVACY_CHOICES).toEqual(web.PRIVACY_CHOICES);
  expect(content.TERMS_OF_USE).toEqual(web.TERMS_OF_USE);
  expect(content.PRIVACY_EMAIL).toBe(web.PRIVACY_EMAIL);
  expect(content.CONTACT_EMAIL).toBe(web.CONTACT_EMAIL);
});
