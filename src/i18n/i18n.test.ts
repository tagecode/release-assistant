import { describe, expect, it } from "vitest";
import i18n from "./index";
import zhCN from "../locales/zh-CN/common.json";
import enUS from "../locales/en-US/common.json";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("i18n resources", () => {
  it("provides Chinese and English navigation copy", async () => {
    await i18n.changeLanguage("zh-CN");
    expect(i18n.t("nav.home")).toBe("工作台");
    expect(i18n.t("settings.title")).toBe("设置");

    await i18n.changeLanguage("en-US");
    expect(i18n.t("nav.home")).toBe("Workbench");
    expect(i18n.t("settings.title")).toBe("Settings");
  });

  it("keeps Chinese and English resource keys in sync", () => {
    expect(flattenKeys(zhCN).sort()).toEqual(flattenKeys(enUS).sort());
  });

  it("returns the key instead of crashing when a translation is missing", async () => {
    await i18n.changeLanguage("en-US");
    expect(i18n.t("does.not.exist")).toBe("does.not.exist");
  });
});
