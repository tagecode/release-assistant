import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { localizeError } from "@/lib/errors";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loadSettings } from "@/lib/settings";
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Package,
  RefreshCw,
  Smartphone,
  Upload,
} from "lucide-react";

interface IconFile {
  path: string;
  label: string;
  size: number;
  url: string | null;
}

interface IconPackResult {
  output_dir: string;
  zip_path: string;
  files: IconFile[];
  warnings: string[];
}

const PLATFORMS = [
  { id: "ios", labelKey: "pages.icons.ios", hintKey: "pages.icons.iosHint" },
  { id: "android", labelKey: "pages.icons.android", hintKey: "pages.icons.androidHint" },
  { id: "play", labelKey: "pages.icons.play", hintKey: "pages.icons.playHint" },
  { id: "stores", labelKey: "pages.icons.stores", hintKey: "pages.icons.storesHint" },
];

export function IconGeneratorPage() {
  const { t } = useTranslation();
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [background, setBackground] = useState("#0f172a");
  const [outputDir, setOutputDir] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(PLATFORMS.map((p) => p.id));
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<IconPackResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadSettings().then((settings) => {
      if (settings.output_dir) setOutputDir(settings.output_dir);
    });
  }, []);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setImageSrc(reader.result as string);
      setResult(null);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const togglePlatform = (id: string) => {
    setPlatforms((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const chooseOutputDir = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: outputDir || undefined,
      });
      if (typeof selected === "string") setOutputDir(selected);
    } catch (err) {
      setError(t("pages.icons.chooseDirError", { message: String(err) }));
    }
  };

  const handleGenerate = async () => {
    if (!imageSrc) return;
    if (!outputDir.trim()) {
      setError(t("pages.icons.needDir"));
      return;
    }
    if (platforms.length === 0) {
      setError(t("pages.icons.needPlatform"));
      return;
    }
    setIsGenerating(true);
    setError(null);
    setResult(null);
    try {
      const pack = await invoke<IconPackResult>("generate_icon_pack", {
        imageBase64: imageSrc.split(",")[1],
        outputDir: outputDir.trim(),
        background,
        platforms,
      });
      setResult(pack);
    } catch (err) {
      setError(localizeError(err, t));
    } finally {
      setIsGenerating(false);
    }
  };

  const reveal = async (path: string) => {
    try {
      await revealItemInDir(path);
    } catch (err) {
      setError(t("pages.icons.openError", { message: String(err) }));
    }
  };

  const previews = result?.files.filter((file) => file.url) ?? [];

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("pages.icons.title")}</h1>
        <p className="text-lg text-muted-foreground">
          {t("pages.icons.subtitle")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.icons.source")}</CardTitle>
              <CardDescription>{t("pages.icons.sourceHint")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8">
                {imageSrc ? (
                  <div className="space-y-3">
                    <img
                      src={imageSrc}
                      alt={t("pages.icons.source")}
                      className="mx-auto h-32 w-32 rounded-lg object-cover shadow-md"
                    />
                    <Label htmlFor="icon-upload" className="cursor-pointer text-sm">
                      {t("pages.icons.change")}
                    </Label>
                  </div>
                ) : (
                  <>
                    <Upload className="mb-4 h-12 w-12 text-muted-foreground" />
                    <Label htmlFor="icon-upload" className="cursor-pointer text-sm">
                      {t("pages.icons.upload")}
                    </Label>
                  </>
                )}
                <input
                  id="icon-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.icons.platforms")}</CardTitle>
              <CardDescription>{t("pages.icons.platformsDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {PLATFORMS.map((platform) => {
                const checked = platforms.includes(platform.id);
                return (
                  <button
                    key={platform.id}
                    type="button"
                    onClick={() => togglePlatform(platform.id)}
                    className={`flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                      checked ? "border-primary bg-primary/5" : "hover:bg-accent"
                    }`}
                  >
                    <div
                      className={`flex h-5 w-5 items-center justify-center rounded border ${
                        checked ? "border-primary bg-primary text-primary-foreground" : ""
                      }`}
                    >
                      {checked && <CheckCircle2 className="h-4 w-4" />}
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-medium">{t(platform.labelKey)}</div>
                      <div className="text-xs text-muted-foreground">{t(platform.hintKey)}</div>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.icons.output")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="output-dir">{t("pages.icons.outputDir")}</Label>
                <div className="flex gap-2">
                  <Input
                    id="output-dir"
                    value={outputDir}
                    onChange={(e) => setOutputDir(e.target.value)}
                    placeholder={t("pages.icons.placeholder")}
                  />
                  <Button type="button" variant="outline" size="icon" onClick={chooseOutputDir}>
                    <FolderOpen className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("pages.icons.warning")}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Label htmlFor="background" className="text-sm">
                  {t("pages.icons.background")}
                </Label>
                <input
                  id="background"
                  type="color"
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  className="h-9 w-14 cursor-pointer rounded border bg-transparent"
                />
                <span className="text-sm text-muted-foreground">{background}</span>
              </div>

              <Button
                onClick={handleGenerate}
                disabled={!imageSrc || isGenerating || platforms.length === 0}
                className="w-full"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    {t("pages.icons.generating")}
                  </>
                ) : (
                  <>
                    <Package className="mr-2 h-4 w-4" />
                    {t("pages.icons.generate")}
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          {error && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
              {error}
            </div>
          )}

          {result ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-green-600" />
                    {t("pages.icons.complete")}
                  </CardTitle>
                  <CardDescription>
                    {t("pages.icons.files", { count: result.files.length })}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium">{result.output_dir}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          ZIP：{result.zip_path}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => reveal(result.output_dir)}
                      >
                        {t("pages.icons.openDir")}
                      </Button>
                    </div>
                  </div>

                  {result.warnings.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                      {result.warnings.map((warning) => (
                        <div key={warning} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <span>{warning}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {previews.map((file) => (
                      <div key={file.path} className="space-y-1 rounded-lg border p-3">
                        <img
                          src={file.url ?? ""}
                          alt={file.label}
                          className="mx-auto h-16 w-16 rounded-lg object-contain"
                        />
                        <p className="truncate text-center text-xs font-medium">{file.label}</p>
                        <p className="text-center text-[11px] text-muted-foreground">
                          {file.size}px
                        </p>
                      </div>
                    ))}
                  </div>

                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => reveal(result.zip_path)}
                  >
                    <FolderOpen className="mr-2 h-4 w-4" />
                    {t("pages.icons.revealZip")}
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t("pages.icons.structure")}</CardTitle>
                  <CardDescription>{t("pages.icons.structureDesc")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs leading-6">
{`ios/AppIcon.appiconset/Contents.json
android/res/mipmap-mdpi/ic_launcher.png
android/res/mipmap-anydpi-v26/ic_launcher.xml
android/res/values/ic_launcher_background.xml
play-store/icon-512.png
stores/icon-512.png
icon-pack.zip`}
                  </pre>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                    <Smartphone className="h-4 w-4" />
                    {t("pages.icons.iosNote")}
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card className="flex min-h-[420px] items-center justify-center">
              <CardContent className="text-center text-muted-foreground">
                <Package className="mx-auto mb-4 h-16 w-16 opacity-40" />
                <p>{t("pages.icons.empty")}</p>
                <p className="mt-1 text-sm">{t("pages.icons.emptyHint")}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
