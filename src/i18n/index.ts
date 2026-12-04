import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import zhCN from "@/locales/zh-CN/common.json";
import enUS from "@/locales/en-US/common.json";
import { resolveLanguage } from "@/lib/settings";

void i18n.use(initReactI18next).init({
  resources: {
    "zh-CN": { common: zhCN },
    "en-US": { common: enUS },
  },
  lng: resolveLanguage("system"),
  fallbackLng: "en-US",
  supportedLngs: ["zh-CN", "en-US"],
  defaultNS: "common",
  ns: ["common"],
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
  missingKeyHandler: (_languages, namespace, key) => {
    if (import.meta.env.DEV) {
      console.warn(`[i18n] missing key: ${namespace}:${key}`);
    }
  },
});

export default i18n;
