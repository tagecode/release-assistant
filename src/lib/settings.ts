import { invoke } from "@tauri-apps/api/core";

export type LanguagePreference = "system" | "zh-CN" | "en-US";
export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export interface AppSettings {
  language: LanguagePreference;
  output_dir: string;
  theme: ThemePreference;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: "system",
  output_dir: "",
  theme: "system",
};

const STORAGE_KEY = "release-assistant.settings";

const LANGUAGES: LanguagePreference[] = ["system", "zh-CN", "en-US"];
const THEMES: ThemePreference[] = ["system", "light", "dark"];

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function normalizeSettings(value: unknown): AppSettings {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_SETTINGS };
  }

  const candidate = value as Partial<Record<keyof AppSettings, unknown>>;
  const language = LANGUAGES.includes(candidate.language as LanguagePreference)
    ? (candidate.language as LanguagePreference)
    : DEFAULT_SETTINGS.language;
  const theme = THEMES.includes(candidate.theme as ThemePreference)
    ? (candidate.theme as ThemePreference)
    : DEFAULT_SETTINGS.theme;
  const outputDir =
    typeof candidate.output_dir === "string" ? candidate.output_dir : "";

  return { language, theme, output_dir: outputDir };
}

export function resolveLanguage(
  preference: LanguagePreference,
  navigatorLanguage = typeof navigator === "undefined" ? "en-US" : navigator.language,
): "zh-CN" | "en-US" {
  if (preference === "zh-CN" || preference === "en-US") {
    return preference;
  }
  return navigatorLanguage.toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
}

export function resolveTheme(
  preference: ThemePreference,
  prefersDark = typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches,
): ResolvedTheme {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return prefersDark ? "dark" : "light";
}

export function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

export async function loadSettings(): Promise<AppSettings> {
  if (isTauriRuntime()) {
    try {
      return normalizeSettings(await invoke("load_settings"));
    } catch (error) {
      console.warn("无法从后端读取设置，回退到本地存储", error);
    }
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS };
  } catch (error) {
    console.warn("无法读取本地设置", error);
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const normalized = normalizeSettings(settings);
  if (isTauriRuntime()) {
    try {
      await invoke("save_settings", { settings: normalized });
      return;
    } catch (error) {
      console.warn("无法写入后端设置，回退到本地存储", error);
    }
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
}
