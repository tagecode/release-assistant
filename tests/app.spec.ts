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

async function installTauriMock(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    let nextId = 1;
    const callbacks = new Map<number, unknown>();
    (window as any).__TAURI_INTERNALS__ = {
      transformCallback: (cb: unknown) => {
        const id = nextId++;
        callbacks.set(id, cb);
        return id;
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
      convertFileSrc: (path: string) => path,
      invoke: async (cmd: string) => {
        switch (cmd) {
          case "load_settings":
            return { language: "en-US", output_dir: "/tmp", theme: "light" };
          case "save_settings":
            return null;
          case "plugin:dialog|open":
            return "/tmp/demo.apk";
          case "plugin:event|listen":
          case "plugin:event|unlisten":
            return 1;
          case "get_file_info":
            return {
              file_name: "demo.apk",
              file_extension: "apk",
              file_size: 1024,
              file_size_readable: "1.0 KB",
              file_path: "/tmp/demo.apk",
              modified_at: 1700000000,
              md5: "900150983cd24fb0d6963f7d28e17f72",
              sha1: "a9993e364706816aba3e25717850c26c9cd0d89d",
              sha256:
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            };
          case "verify_apk_signature":
            return {
              file_name: "demo.apk",
              file_size: 1024,
              verified: true,
              schemes: [
                { version: "v2", present: true, verified: true, details: null },
              ],
              certificates: [
                {
                  subject: "CN=Fixture, O=Release Assistant, C=US",
                  issuer: "CN=Fixture, O=Release Assistant, C=US",
                  valid_from: "2026-01-01",
                  valid_to: "2050-01-01",
                  signature_algorithm: "SHA256withRSA",
                  sha1: "1111111111111111111111111111111111111111",
                  sha256:
                    "2222222222222222222222222222222222222222222222222222222222222222",
                  is_debug: false,
                  expired: true,
                  not_yet_valid: false,
                },
              ],
              warnings: [],
              errors: [],
            };
          case "parse_android_package":
            return {
              package_name: "com.example.demo",
              app_name: "Demo App",
              app_icon_path: "res/mipmap-hdpi/ic_launcher.png",
              architectures: ["arm64-v8a"],
              permission_groups: [
                {
                  level: "dangerous",
                  permissions: ["android.permission.CAMERA"],
                },
              ],
              version_name: "1.0.0",
              version_code: "1",
              min_sdk_version: "24",
              target_sdk_version: "36",
              compile_sdk_version: "36",
              permissions: ["android.permission.CAMERA"],
              activities: [],
              services: [],
              receivers: [],
              providers: [],
              file_size: 1024,
              file_size_readable: "1.0 KB",
            };
          default:
            return null;
        }
      },
    };
  });
}

test("reads file info through the mocked Tauri IPC", async ({ page }) => {
  await installTauriMock(page);
  await page.goto("/package-info");

  await page.getByRole("button", { name: "Choose file" }).click();
  await expect(page.getByText("/tmp/demo.apk")).toBeVisible();
  await page.getByRole("button", { name: "Read info" }).click();
  await expect(
    page.getByText("900150983cd24fb0d6963f7d28e17f72", { exact: true }),
  ).toBeVisible();
});

test("parses an APK through the mocked Tauri IPC", async ({ page }) => {
  await installTauriMock(page);
  await page.goto("/package-parse");

  await page.getByRole("button", { name: "Choose file" }).click();
  await page.getByRole("button", { name: "Parse package" }).click();
  await expect(page.getByText("com.example.demo").first()).toBeVisible();
  await expect(page.getByText("Demo App", { exact: true })).toBeVisible();
  await expect(page.getByText("arm64-v8a").first()).toBeVisible();
});

test("verifies a signature through the mocked Tauri IPC", async ({ page }) => {
  await installTauriMock(page);
  await page.goto("/apk-signature");

  await page.getByRole("button", { name: "Choose APK" }).click();
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("Signature valid")).toBeVisible();
  await expect(page.getByText("Signing certificate has expired")).toBeVisible();
  await expect(page.getByText("SHA256withRSA")).toBeVisible();
});
