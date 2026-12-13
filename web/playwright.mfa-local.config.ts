// Temporary: runs the two-step spec on spare ports against a private stack.
import base from "./playwright.config";

export default {
  ...base,
  reporter: "line",
  use: { ...base.use, baseURL: "http://127.0.0.1:3517" },
  webServer: [{
    ...(base.webServer as { env: Record<string, string> }[])[0],
    command: "npm run build && npm run start -- -p 3517",
    url: "http://127.0.0.1:3517",
    reuseExistingServer: false,
    timeout: 600_000,
    env: { ...(base.webServer as { env: Record<string, string> }[])[0].env, PORT: "3517", SITE_URL: "http://127.0.0.1:3517" },
  }],
  projects: [{ name: "mfa", testMatch: /mfa-gate\.spec\.ts/, use: { viewport: { width: 1280, height: 900 } } }],
};
