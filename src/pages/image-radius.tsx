import { useState } from "react";
import { useTranslation } from "react-i18next";
import { localizeError } from "@/lib/errors";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { DownloadDialog, DownloadOptions } from "@/components/download-dialog";
import { Upload, RefreshCw, CheckCircle2 } from "lucide-react";

type RadiusMode = "px" | "percent" | "circle";

export function ImageRadiusPage() {
  const { t } = useTranslation();
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [radius, setRadius] = useState([16]);
  const [percent, setPercent] = useState([10]);
  const [mode, setMode] = useState<RadiusMode>("px");
  const [outputFormat, setOutputFormat] = useState("png");
  const [quality, setQuality] = useState([90]);
  const [transparent, setTransparent] = useState(true);
  const [background, setBackground] = useState("#ffffff");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadOptions, setDownloadOptions] = useState<DownloadOptions | null>(null);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setImageSrc(reader.result as string);
      setProcessedImage(null);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleProcess = async () => {
    if (!imageSrc) return;
    setIsProcessing(true);
    setError(null);
    try {
      const result = await invoke<string>("add_image_radius", {
        imageBase64: imageSrc.split(",")[1],
        radius: radius[0],
        radiusPercent: mode === "percent" ? percent[0] : null,
        circle: mode === "circle",
        background: transparent && outputFormat !== "jpg" ? "" : background,
        outputFormat: `image/${outputFormat}`,
        quality: quality[0],
      });
      setProcessedImage(result);
    } catch (err) {
      setError(localizeError(err, t));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!processedImage) return;
    const binary = atob(processedImage.split(",")[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    setDownloadOptions({
      fileName: `rounded.${outputFormat}`,
      fileData: bytes,
      filters: [{ name: t("pages.radius.formatImages", { format: outputFormat.toUpperCase() }), extensions: [outputFormat] }],
      preview: processedImage,
    });
    setDownloadOpen(true);
  };

  const displayRadius =
    mode === "circle" ? "50%" : mode === "percent" ? `${percent[0]}%` : `${radius[0]}px`;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("pages.radius.title")}</h1>
        <p className="text-lg text-muted-foreground">
          {t("pages.radius.subtitle")}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.radius.upload")}</CardTitle>
              <CardDescription>{t("pages.radius.support")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8">
                {imageSrc ? (
                  <div className="space-y-3 text-center">
                    <img
                      src={imageSrc}
                      alt={t("pages.radius.original")}
                      className="mx-auto h-32 w-32 rounded-lg object-cover shadow-md"
                    />
                    <Label htmlFor="image-upload" className="cursor-pointer text-sm">
                      {t("pages.radius.change")}
                    </Label>
                  </div>
                ) : (
                  <>
                    <Upload className="mb-4 h-12 w-12 text-muted-foreground" />
                    <Label htmlFor="image-upload" className="cursor-pointer text-sm">
                      {t("pages.radius.uploadHint")}
                    </Label>
                  </>
                )}
                <input
                  id="image-upload"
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
              <CardTitle>{t("pages.radius.settings")}</CardTitle>
              <CardDescription>{t("pages.radius.current", { value: displayRadius })}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: "px" as RadiusMode, label: t("pages.radius.px") },
                  { value: "percent" as RadiusMode, label: t("pages.radius.percent") },
                  { value: "circle" as RadiusMode, label: t("pages.radius.circle") },
                ].map((item) => (
                  <Button
                    key={item.value}
                    size="sm"
                    variant={mode === item.value ? "default" : "outline"}
                    onClick={() => setMode(item.value)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              {mode === "px" && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <Label>{t("pages.radius.radius")}</Label>
                    <span className="text-muted-foreground">{radius[0]}px</span>
                  </div>
                  <Slider value={radius} onValueChange={setRadius} min={0} max={256} step={1} />
                </div>
              )}
              {mode === "percent" && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <Label>{t("pages.radius.ratio")}</Label>
                    <span className="text-muted-foreground">{percent[0]}%</span>
                  </div>
                  <Slider value={percent} onValueChange={setPercent} min={0} max={50} step={1} />
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {["png", "jpg", "webp"].map((format) => (
                  <Button
                    key={format}
                    size="sm"
                    variant={outputFormat === format ? "default" : "outline"}
                    onClick={() => {
                      setOutputFormat(format);
                      if (format !== "png") setTransparent(false);
                    }}
                    className="uppercase"
                  >
                    {format}
                  </Button>
                ))}
              </div>

              {outputFormat === "jpg" ? (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <Label>{t("pages.radius.quality")}</Label>
                    <span className="text-muted-foreground">{quality[0]}%</span>
                  </div>
                  <Slider value={quality} onValueChange={setQuality} min={1} max={100} step={1} />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <div>
                    <Label className="text-sm">{t("pages.radius.transparent")}</Label>
                    <p className="text-xs text-muted-foreground">{t("pages.radius.transparentHint")}</p>
                  </div>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={transparent}
                    onChange={(e) => setTransparent(e.target.checked)}
                  />
                </div>
              )}

              {(!transparent || outputFormat === "jpg") && (
                <div className="flex items-center gap-3">
                  <Label htmlFor="background" className="text-sm">
                    {t("pages.radius.background")}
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
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.radius.actions")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                onClick={handleProcess}
                disabled={!imageSrc || isProcessing}
                className="w-full"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    {t("pages.radius.processing")}
                  </>
                ) : (
                  t("pages.radius.apply")
                )}
              </Button>
              <Button
                onClick={handleDownload}
                disabled={!processedImage}
                variant="outline"
                className="w-full"
              >
                {t("pages.radius.download")}
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>{t("pages.radius.preview")}</CardTitle>
            <CardDescription>
              {processedImage ? t("pages.radius.result") : t("pages.radius.original")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive">
                {error}
              </div>
            )}
            {processedImage && (
              <div className="flex items-center gap-2 rounded-lg border border-green-500/50 bg-green-500/10 p-3 text-sm text-green-700 dark:text-green-400">
                <CheckCircle2 className="h-4 w-4" /> {t("pages.radius.success")}
              </div>
            )}
            <div className="flex min-h-[420px] items-center justify-center rounded-lg bg-muted/30 p-8">
              {imageSrc ? (
                <img
                  src={processedImage || imageSrc}
                  alt={t("pages.radius.preview")}
                  className="mx-auto max-w-full shadow-lg"
                  style={{
                    maxHeight: 380,
                    borderRadius: processedImage ? 0 : displayRadius,
                  }}
                />
              ) : (
                <div className="text-center text-muted-foreground">
                  <Upload className="mx-auto mb-4 h-16 w-16 opacity-50" />
                  <p>{t("pages.radius.uploadPrompt")}</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <DownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        options={downloadOptions}
      />
    </div>
  );
}
