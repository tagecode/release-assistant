import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  applyTheme,
  loadSettings,
  normalizeSettings,
  resolveLanguage,
  resolveTheme,
  saveSettings,
} from "./settings";

describe("settings normalization", () => {
  it("falls back to defaults for invalid values", () => {
    expect(normalizeSettings({ language: "fr", theme: "blue", output_dir: 42 })).toEqual(
      DEFAULT_SETTINGS,
    );
  });

  it("keeps valid values and trims nothing unexpected", () => {
    expect(
      normalizeSettings({
        language: "en-US",
        theme: "dark",
        output_dir: "/tmp/out",
      }),
    ).toEqual({ language: "en-US", theme: "dark", output_dir: "/tmp/out" });
  });
});

describe("language resolution", () => {
  it("follows Chinese system locales", () => {
    expect(resolveLanguage("system", "zh-CN")).toBe("zh-CN");
    expect(resolveLanguage("system", "zh-TW")).toBe("zh-CN");
  });

  it("falls back to English for unsupported system locales", () => {
    expect(resolveLanguage("system", "fr-FR")).toBe("en-US");
    expect(resolveLanguage("system", "ja-JP")).toBe("en-US");
  });

  it("respects an explicit preference", () => {
    expect(resolveLanguage("en-US", "zh-CN")).toBe("en-US");
    expect(resolveLanguage("zh-CN", "en-US")).toBe("zh-CN");
  });
});

describe("theme resolution", () => {
  it("follows the system preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("respects an explicit preference", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("applies the dark class to the document", () => {
    applyTheme("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    applyTheme("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});

describe("settings persistence fallback", () => {
  it("round-trips through localStorage outside Tauri", async () => {
    await saveSettings({ language: "en-US", theme: "dark", output_dir: "/tmp/x" });
    await expect(loadSettings()).resolves.toEqual({
      language: "en-US",
      theme: "dark",
      output_dir: "/tmp/x",
    });
  });

  it("returns defaults when storage is empty or corrupt", async () => {
    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
    localStorage.setItem("release-assistant.settings", "{not json");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
    warn.mockRestore();
  });
});
