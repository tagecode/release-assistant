import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { open } from "@tauri-apps/plugin-dialog";
import { CheckCircle2, FolderOpen, Languages, Monitor, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettings } from "@/contexts/SettingsContext";
import type { LanguagePreference, ThemePreference } from "@/lib/settings";

export function SettingsPage() {
  const { t } = useTranslation();
  const { settings, saving, saveError, updateSettings } = useSettings();
  const [outputDir, setOutputDir] = useState(settings.output_dir);

  useEffect(() => {
    setOutputDir(settings.output_dir);
  }, [settings.output_dir]);

  const chooseDirectory = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: outputDir || undefined,
        title: t("settings.output.label"),
      });
      if (typeof selected === "string") {
        setOutputDir(selected);
        await updateSettings({ output_dir: selected });
      }
    } catch {
      // Browser preview and non-Tauri environments simply keep the text input.
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("settings.title")}</h1>
        <p className="text-muted-foreground">{t("settings.description")}</p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start gap-3 space-y-0">
          <Languages className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle className="text-base">{t("settings.language.label")}</CardTitle>
            <CardDescription>{t("settings.language.description")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Label htmlFor="language" className="sr-only">
            {t("settings.language.label")}
          </Label>
          <select
            id="language"
            value={settings.language}
            onChange={(event) =>
              void updateSettings({
                language: event.target.value as LanguagePreference,
              })
            }
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option value="system">{t("settings.language.system")}</option>
            <option value="zh-CN">{t("settings.language.zhCN")}</option>
            <option value="en-US">{t("settings.language.enUS")}</option>
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start gap-3 space-y-0">
          <Monitor className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle className="text-base">{t("settings.theme.label")}</CardTitle>
            <CardDescription>{t("settings.theme.description")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Label htmlFor="theme" className="sr-only">
            {t("settings.theme.label")}
          </Label>
          <select
            id="theme"
            value={settings.theme}
            onChange={(event) =>
              void updateSettings({
                theme: event.target.value as ThemePreference,
              })
            }
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option value="system">{t("settings.theme.system")}</option>
            <option value="light">{t("settings.theme.light")}</option>
            <option value="dark">{t("settings.theme.dark")}</option>
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start gap-3 space-y-0">
          <FolderOpen className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle className="text-base">{t("settings.output.label")}</CardTitle>
            <CardDescription>{t("settings.output.description")}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            <Input
              id="output-dir"
              value={outputDir}
              onChange={(event) => setOutputDir(event.target.value)}
              placeholder={t("settings.output.placeholder")}
            />
            <Button type="button" variant="outline" onClick={() => void chooseDirectory()}>
              {t("actions.chooseDirectory")}
            </Button>
            <Button
              type="button"
              onClick={() => void updateSettings({ output_dir: outputDir.trim() })}
            >
              {t("actions.save")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start gap-3 space-y-0">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div className="space-y-1">
            <CardTitle className="text-base">{t("settings.privacy.title")}</CardTitle>
            <CardDescription>{t("settings.privacy.description")}</CardDescription>
          </div>
        </CardHeader>
      </Card>

      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
        <CheckCircle2 className="h-4 w-4" />
        {saveError
          ? t("settings.saveError", { message: saveError })
          : saving
            ? t("actions.saving")
            : t("actions.saved")}
      </p>
    </div>
  );
}
