import { describe, expect, it } from "vitest";
import i18n from "./index";

describe("i18n resources", () => {
  it("provides Chinese and English navigation copy", async () => {
    await i18n.changeLanguage("zh-CN");
    expect(i18n.t("nav.home")).toBe("工作台");
    expect(i18n.t("settings.title")).toBe("设置");

    await i18n.changeLanguage("en-US");
    expect(i18n.t("nav.home")).toBe("Workbench");
    expect(i18n.t("settings.title")).toBe("Settings");
  });

  it("returns the key instead of crashing when a translation is missing", async () => {
    await i18n.changeLanguage("en-US");
    expect(i18n.t("does.not.exist")).toBe("does.not.exist");
  });
});
