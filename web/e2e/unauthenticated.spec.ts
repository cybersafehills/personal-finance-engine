import { expect, test } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";

// Runs with no session at all (see playwright.config.ts's "unauthenticated"
// project - no dependency on auth.setup.ts) - covers the pre-auth shell,
// which master prompt §24's definition-of-done calls out explicitly
// ("Reports and Profile actions appear correctly... existing auth...
// workflows remain functional").

// Logos, Fold stills and the email image are loaded by URL, including by mail
// clients with no session: each must be served, never redirected to /login.
test("brand artwork is served signed out", async ({ request }) => {
  const poses = ["welcome", "spending-review", "guide", "seated", "thinking"];
  const files: [string, string][] = [
    ...poses.map((p): [string, string] => [`/brand/oneledger/fold/v1/${p}.webp`, "image/webp"]),
    ["/brand/oneledger/fold/v1/email-spending-review.png", "image/png"],
    ["/brand/oneledger/steady/mark-olive-lime.svg", "image/svg+xml"],
    ["/brand/oneledger/steady/horizontal-olive-lime.svg", "image/svg+xml"],
    ["/brand/oneledger/stage-strokes.svg", "image/svg+xml"],
  ];
  for (const [path, type] of files) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toContain(type);
    expect((await response.body()).length, path).toBeLessThan(60_000);
  }
});

test("the login page renders with no application shell chrome", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  // exact: true - the show/hide toggle's own aria-label ("Show password")
  // also matches a substring search for "Password".
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();

  // The unified shell header/nav must be entirely absent pre-auth - see
  // AppShell's `{userEmail && (...)}` gating and the commit that
  // introduced it ("hide app nav/header on unauthenticated auth pages").
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByLabel("Account menu")).toHaveCount(0);
  await expect(page.getByLabel("Open reports")).toHaveCount(0);
});

test("the signup page renders with no application shell chrome", async ({ page }) => {
  await page.goto("/signup");

  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByLabel("Account menu")).toHaveCount(0);
});

test("the email verification page is public and provides recovery paths", async ({ page }) => {
  await page.goto("/verify-email?status=expired");

  await expect(page.getByRole("heading", { name: "Check your email" }))
    .toBeVisible();
  await expect(page.getByText(/verification link has expired/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Return to sign up" }))
    .toBeVisible();
  await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(0);
});

test("an incomplete confirmation callback returns to verification recovery", async ({ page }) => {
  await page.goto("/auth/callback");

  await expect(page).toHaveURL(/\/verify-email\?status=missing$/);
  await expect(page.getByText(/verification link is incomplete/i))
    .toBeVisible();
});

test("email verification page has no serious/critical automated accessibility violations", async ({ page }) => {
  await page.goto("/verify-email?status=expired");
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrWorse = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

  expect(seriousOrWorse, JSON.stringify(seriousOrWorse, null, 2)).toEqual([]);
});

test("login page has no serious/critical automated accessibility violations", async ({ page }) => {
  await page.goto("/login");

  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrWorse = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

  expect(seriousOrWorse, JSON.stringify(seriousOrWorse, null, 2)).toEqual([]);
});

test("the sign-up page is accessible and makes no encryption claim", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("heading", { name: "Create your account." })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/end[- ]to[- ]end/i);
  const results = await new AxeBuilder({ page }).analyze();
  const seriousOrWorse = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(seriousOrWorse, JSON.stringify(seriousOrWorse, null, 2)).toEqual([]);
});

for (const [path, heading] of [
  ["/auth/reset-password", "Forgot your password?"],
  ["/auth/reset-password/confirm", "Choose a new password."],
]) {
  test(`${path} uses the sign-in layout and is accessible`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByRole("banner")).toHaveCount(0);
    const results = await new AxeBuilder({ page }).analyze();
    const seriousOrWorse = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(seriousOrWorse, JSON.stringify(seriousOrWorse, null, 2)).toEqual([]);
  });
}

test("a dead password reset link says so and offers a new one", async ({ page }) => {
  await page.goto("/auth/callback?next=/auth/reset-password/confirm");

  await expect(page).toHaveURL(/\/auth\/reset-password\?status=missing$/);
  await expect(page.getByText(/reset link is incomplete/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to sign in" })).toBeVisible();
});

test(
  "login page - visual regression (desktop)",
  { tag: "@visual" },
  async ({ page }) => {
    // The scene follows the device clock (Day 06:00-17:59): pin it to Day.
    await page.clock.setFixedTime(new Date(2026, 5, 15, 10, 0));
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await expect(page).toHaveScreenshot("login-desktop.png", {
      fullPage: true,
    });
  },
);

test(
  "login page - visual regression (mobile viewport)",
  { tag: "@visual" },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(2026, 5, 15, 21, 0));
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await expect(page).toHaveScreenshot("login-mobile.png", { fullPage: true });
  },
);

test("the sign-in scene is Day from 06:00 to 17:59 and Night otherwise, by the device clock", async ({ page }) => {
  const scene = page.locator(".auth-scene");
  const look = page.getByRole("switch", { name: "Night look" });

  await page.clock.setFixedTime(new Date(2026, 5, 15, 17, 59));
  await page.goto("/login");
  await expect(scene).toHaveAttribute("data-look", "day");
  await expect(look).toHaveAttribute("aria-checked", "false");

  await page.clock.setFixedTime(new Date(2026, 5, 15, 18, 0));
  await page.goto("/login");
  await expect(scene).toHaveAttribute("data-look", "night");
  await expect(look).toHaveAttribute("aria-checked", "true");

  // The switch flips it for now, and the flip holds on the way to sign-up.
  await look.click();
  await expect(scene).toHaveAttribute("data-look", "day");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create your account." })).toBeVisible();
  await expect(page.locator(".auth-scene")).toHaveAttribute("data-look", "day");
});

async function hasNoHorizontalOverflow(page: import("@playwright/test").Page) {
  return page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth + 1
  );
}

// Master prompt §19's responsive test matrix, automated, for the pre-auth
// shell - see responsive-matrix.spec.ts for the authenticated equivalent
// (kept in a separate file so its tests run in the right project - see
// that file's own comment).
const BREAKPOINTS = [
  { name: "small mobile", width: 320, height: 720 },
  { name: "mobile (iPhone-ish)", width: 375, height: 812 },
  { name: "mobile (390)", width: 390, height: 844 },
  { name: "large mobile", width: 428, height: 926 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "laptop", width: 1280, height: 800 },
  { name: "desktop", width: 1440, height: 900 },
  { name: "wide desktop", width: 1920, height: 1080 },
];

for (const bp of BREAKPOINTS) {
  test(`login page has no horizontal overflow at ${bp.name} (${bp.width}x${bp.height})`, async ({ page }) => {
    await page.setViewportSize({ width: bp.width, height: bp.height });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    expect(
      await hasNoHorizontalOverflow(page),
      `horizontal overflow at ${bp.width}px`,
    ).toBe(true);
  });
}

test("login page renders correctly with prefers-reduced-motion and forced-colors", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  expect(await hasNoHorizontalOverflow(page)).toBe(true);
});


test("onboarding configuration is public while adjacent API paths stay protected", async ({ request }) => {
  const configuration = await request.get("/api/growth/configuration", { maxRedirects: 0 });
  expect(configuration.status()).toBe(200);
  expect(await configuration.json()).toEqual({ configuration: null });
  for (const path of ["/api/growth/configuration/private", "/api/growth/profile"]) {
    const protectedResponse = await request.get(path, { maxRedirects: 0 });
    expect(protectedResponse.status()).toBe(307);
    expect(protectedResponse.headers().location).toContain("/login?next=");
  }
  const post = await request.post("/api/growth/configuration", { maxRedirects: 0 });
  expect(post.status()).toBe(307);
});

// The proxy sends every other signed-out request to /login (its matcher in proxy.ts).
test("Apple's billing messages and guide clips are served without sign-in", async ({ request }) => {
  const apple = await request.post("/api/billing/apple/notifications", { data: {}, maxRedirects: 0 });
  // The route answers for itself: off here (404), or refusing an unsigned message (400).
  expect([400, 404]).toContain(apple.status());

  const clip = await request.get("/guides/app-experience-pay/clip.mp4", { maxRedirects: 0 });
  expect(clip.status()).toBe(200);
  expect(clip.headers()["content-type"]).toContain("video/mp4");

  const page = await request.get("/transactions", { maxRedirects: 0 });
  expect(page.status()).toBe(307);
});
