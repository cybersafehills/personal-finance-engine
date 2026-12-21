import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { loadEnv } from "vite";

// SITE is the canonical marketing origin. It is a build-time setting so the
// canonical URLs / sitemap never point at an unverified host.
const env = { ...loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), "PUBLIC_"), ...process.env };
const site = process.env.PUBLIC_SITE_URL || "https://www.oneledger.me";

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "never",
  // /pricing is a placeholder until plans are published, so keep it out of the sitemap.
  integrations: [sitemap({ filter: (page) => env.PUBLIC_PRICING_ENABLED === "true" || !/\/pricing\/?$/.test(page) })],
  vite: { plugins: [tailwindcss()] },
});
