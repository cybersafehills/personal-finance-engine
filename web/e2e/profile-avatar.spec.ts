import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import { adminClient, testUserId } from "./seed";

// The profile avatar editor on /settings/profile and the account button that
// shows it. The e2e user is shared, so the avatar is reset afterwards.

// A real 64 x 48 JPEG: the editor re-encodes it in the browser before sending.
const PHOTO = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAwAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDnKKKK8Q/UAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/9k=",
  "base64",
);

async function resetAvatar() {
  const admin = adminClient();
  const id = await testUserId(admin);
  await admin.from("profiles").update({
    profile_avatar: { kind: "initials", color: "indigo", sticker: null, path: null },
  }).eq("id", id);
  const { data } = await admin.storage.from("profile-avatars").list(id);
  if (data?.length) {
    await admin.storage.from("profile-avatars").remove(data.map((o) => `${id}/${o.name}`));
  }
}

test.beforeEach(resetAvatar);
test.afterAll(resetAvatar);

test("a sticker saves and shows on the account button", async ({ page }) => {
  await page.goto("/settings/profile");
  await page.getByRole("button", { name: "Sticker", exact: true }).click();
  await page.getByRole("button", { name: "Classic", exact: true }).click();
  await page.getByRole("button", { name: "Cat sticker" }).click();
  await page.getByRole("button", { name: "Save avatar" }).click();
  await expect(page.getByText("Avatar saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Account menu" })).toContainText("🐱");
});

test("a photo is re-encoded, uploaded privately and shown", async ({ page }) => {
  await page.goto("/settings/profile");
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await page.locator("#avatar-photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await page.getByRole("button", { name: "Save avatar" }).click();
  await expect(page.getByText("Avatar saved.")).toBeVisible();

  const admin = adminClient();
  const id = await testUserId(admin);
  const { data: profile } = await admin.from("profiles").select("profile_avatar").eq("id", id).single();
  const avatar = profile!.profile_avatar as { kind: string; path: string };
  expect(avatar.kind).toBe("photo");
  expect(avatar.path).toMatch(new RegExp(`^${id}/[0-9a-f-]{36}\\.jpg$`));
  const { data: file } = await admin.storage.from("profile-avatars").download(avatar.path);
  const bytes = new Uint8Array(await file!.arrayBuffer());
  expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8]);

  await expect(page.getByRole("button", { name: "Account menu" }).locator("img")).toBeVisible();
});

test("saving a photo with nothing chosen is refused", async ({ page }) => {
  await page.goto("/settings/profile");
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await page.getByRole("button", { name: "Save avatar" }).click();
  await expect(page.getByText("Choose a photo first.")).toBeVisible();
});

test("replacing a photo removes the old object", async ({ page }) => {
  await page.goto("/settings/profile");
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await page.locator("#avatar-photo").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await page.getByRole("button", { name: "Save avatar" }).click();
  await expect(page.getByText("Avatar saved.")).toBeVisible();
  await page.getByRole("button", { name: "Sticker", exact: true }).click();
  await page.getByRole("button", { name: "Save avatar" }).click();
  await expect(page.getByText("Avatar saved.")).toBeVisible();

  const admin = adminClient();
  const id = await testUserId(admin);
  const { data } = await admin.storage.from("profile-avatars").list(id);
  expect(data ?? []).toHaveLength(0);
});

test("the profile page has no serious accessibility violations", async ({ page }) => {
  await page.goto("/settings/profile");
  await expect(page.getByRole("heading", { name: "Make it yours" })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
});
