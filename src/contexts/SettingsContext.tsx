import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import i18n from "@/i18n";
import { localizeError } from "@/lib/errors";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  applyTheme,
  loadSettings,
  normalizeSettings,
  resolveLanguage,
  resolveTheme,
  saveSettings,
  type ResolvedTheme,
} from "@/lib/settings";

interface SettingsContextValue {
  settings: AppSettings;
  loading: boolean;
  saving: boolean;
  saveError: string | null;
  resolvedLanguage: "zh-CN" | "en-US";
  resolvedTheme: ResolvedTheme;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [resolvedLanguage, setResolvedLanguage] = useState<"zh-CN" | "en-US">(
    resolveLanguage(DEFAULT_SETTINGS.language),
  );
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(
    resolveTheme(DEFAULT_SETTINGS.theme),
  );
  const settingsRef = useRef(settings);

  useEffect(() => {
    let active = true;
    void loadSettings().then((loaded) => {
      if (!active) {
        return;
      }
      const nextLanguage = resolveLanguage(loaded.language);
      const nextTheme = resolveTheme(loaded.theme);
      settingsRef.current = loaded;
      setSettings(loaded);
      setResolvedLanguage(nextLanguage);
      setResolvedTheme(nextTheme);
      applyTheme(nextTheme);
      void i18n.changeLanguage(nextLanguage);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (settings.theme !== "system" || typeof window === "undefined") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      const nextTheme = resolveTheme("system", media.matches);
      setResolvedTheme(nextTheme);
      applyTheme(nextTheme);
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [settings.theme]);

  useEffect(() => {
    if (settings.language !== "system" || typeof window === "undefined") {
      return;
    }
    const handleChange = () => {
      const nextLanguage = resolveLanguage("system");
      setResolvedLanguage(nextLanguage);
      void i18n.changeLanguage(nextLanguage);
    };
    window.addEventListener("languagechange", handleChange);
    return () => window.removeEventListener("languagechange", handleChange);
  }, [settings.language]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSaveError(null);
    const next = normalizeSettings({ ...settingsRef.current, ...patch });
    settingsRef.current = next;
    setSettings(next);

    const nextLanguage = resolveLanguage(next.language);
    const nextTheme = resolveTheme(next.theme);
    setResolvedLanguage(nextLanguage);
    setResolvedTheme(nextTheme);
    applyTheme(nextTheme);
    void i18n.changeLanguage(nextLanguage);

    setSaving(true);
    try {
      await saveSettings(next);
    } catch (error) {
      setSaveError(localizeError(error, i18n.t));
    } finally {
      setSaving(false);
    }
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      loading,
      saving,
      saveError,
      resolvedLanguage,
      resolvedTheme,
      updateSettings,
    }),
    [settings, loading, saving, saveError, resolvedLanguage, resolvedTheme, updateSettings],
  );

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
      </div>
    );
  }

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return context;
}
