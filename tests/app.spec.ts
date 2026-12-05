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
  await expect(page.getByRole("heading", { name: "文件信息" })).toBeVisible();

  await page.goto("/package-parse");
  await expect(
    page.getByRole("heading", { name: /包解析/ }),
  ).toBeVisible();
});


test("renders the signature verifier without invoking the backend", async ({ page }) => {
  await page.goto("/apk-signature");
  await expect(page.getByRole("heading", { name: "APK 签名校验" })).toBeVisible();
  await expect(page.getByRole("button", { name: /选择 APK 文件/ })).toBeVisible();
  await expect(page.getByText("校验结果")).toBeVisible();
});

test("renders the W4 image tools without native dialogs", async ({ page }) => {
  for (const [path, heading] of [
    ["/image-process", "图片尺寸调整"],
    ["/image-radius", "图片圆角处理"],
    ["/icon-generator", "应用图标生成"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
});
