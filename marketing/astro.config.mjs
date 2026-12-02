import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// SITE is the canonical marketing origin. It is a build-time setting so the
// canonical URLs / sitemap never point at an unverified host.
const site = process.env.PUBLIC_SITE_URL || "https://www.oneledger.me";

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "never",
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss()] },
});
