import { expect, test } from "@playwright/test";

test("shows the local-first workbench without an account", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Release workbench" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "File info" })).toHaveCount(0);

  await page.getByRole("button", { name: "Release checks" }).click();
  await expect(page.getByRole("link", { name: "File info" })).toBeVisible();
  await expect(page.getByRole("link", { name: "APK signature" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
});

test("switches language and keeps it after reload", async ({ page }) => {
  await page.goto("/settings");

  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByLabel("Interface language").selectOption("zh-CN");

  await expect(page.getByRole("heading", { name: "设置" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "设置" })).toBeVisible();
});

test("applies the dark theme immediately", async ({ page }) => {
  await page.goto("/settings");

  await page.getByLabel("Appearance").selectOption("dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("renders the file info and package parse tools", async ({ page }) => {
  await page.goto("/package-info");
  await expect(page.getByRole("heading", { name: "File info" })).toBeVisible();

  await page.goto("/package-parse");
  await expect(
    page.getByRole("heading", { name: /Package parse/ }),
  ).toBeVisible();
});


test("renders the signature verifier without invoking the backend", async ({ page }) => {
  await page.goto("/apk-signature");
  await expect(page.getByRole("heading", { name: "APK signature check" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Choose APK/ })).toBeVisible();
  await expect(page.getByText("Result", { exact: true })).toBeVisible();
});

test("renders the W4 image tools without native dialogs", async ({ page }) => {
  for (const [path, heading] of [
    ["/image-process", "Image resize"],
    ["/image-radius", "Image radius"],
    ["/icon-generator", "App icon generator"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
});

test("renders every route in English without raw translation keys", async ({ page }) => {
  const routes = [
    "/",
    "/package-info",
    "/package-parse",
    "/apk-signature",
    "/uuid-generator",
    "/password-generator",
    "/image-process",
    "/image-radius",
    "/icon-generator",
    "/settings",
  ];

  for (const route of routes) {
    await page.goto(route);
    const text = (await page.locator("body").innerText()).replaceAll("简体中文", "");
    expect(text).not.toContain("pages.");
    expect(text).not.toMatch(/[\u4e00-\u9fff]/);
  }
});
