import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { localizeError } from "@/lib/errors";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { DownloadDialog, DownloadOptions } from "@/components/download-dialog";
import { Upload, RefreshCw, CheckCircle2, Lock, Unlock, RotateCcw } from "lucide-react";

type ResizeMode = "fit" | "fill" | "stretch";

export function ImageProcessPage() {
  const { t } = useTranslation();
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [originalSize, setOriginalSize] = useState({ width: 0, height: 0 });
  const [width, setWidth] = useState([800]);
  const [height, setHeight] = useState([600]);
  const [lockRatio, setLockRatio] = useState(true);
  const [resizeMode, setResizeMode] = useState<ResizeMode>("fit");
  const [outputFormat, setOutputFormat] = useState("png");
  const [quality, setQuality] = useState([90]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 下载弹窗相关状态
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [downloadOptions, setDownloadOptions] = useState<DownloadOptions | null>(null);

  // 计算宽高比
  const aspectRatio = originalSize.width > 0 ? originalSize.width / originalSize.height : 1;

  // 当图片改变时更新尺寸
  useEffect(() => {
    if (imageSrc && originalSize.width > 0) {
      setWidth([originalSize.width]);
      setHeight([originalSize.height]);
    }
  }, [imageSrc, originalSize]);

  // 当锁定宽高比时,同步调整高度
  useEffect(() => {
    if (lockRatio && originalSize.width > 0) {
      const newHeight = Math.round(width[0] / aspectRatio);
      setHeight([newHeight]);
    }
  }, [width, lockRatio, aspectRatio]);

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        setImageSrc(result);
        setProcessedImage(null);
        setError(null);

        // 获取原始图片尺寸
        const img = new Image();
        img.onload = () => {
          setOriginalSize({ width: img.width, height: img.height });
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleProcess = async () => {
    if (!imageSrc) return;

    setIsProcessing(true);
    setError(null);

    try {
      // 移除 data URL 前缀
      const base64Data = imageSrc.split(',')[1];

      // 添加小的延迟让 UI 更新
      await new Promise(resolve => setTimeout(resolve, 50));

      // 调用 Rust 后端调整图片尺寸
      const result = await invoke<string>("resize_image", {
        imageBase64: base64Data,
        targetWidth: width[0],
        targetHeight: height[0],
        mode: resizeMode,
        outputFormat: `image/${outputFormat}`,
        quality: quality[0]
      });

      setProcessedImage(result);
    } catch (err) {
      console.error(t("pages.resize.processFailed"), err);
      setError(localizeError(err, t));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!processedImage) return;

    const base64Data = processedImage.split(',')[1];
    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // 设置下载选项并打开弹窗
    setDownloadOptions({
      fileName: `resized-${width[0]}x${height[0]}.${outputFormat}`,
      fileData: bytes,
      filters: [{
        name: t("pages.resize.formatImages", { format: outputFormat.toUpperCase() }),
        extensions: [outputFormat]
      }],
      preview: processedImage
    });
    setDownloadDialogOpen(true);
  };

  const handleReset = () => {
    if (originalSize.width > 0) {
      setWidth([originalSize.width]);
      setHeight([originalSize.height]);
    }
  };

  // 店铺/平台常用尺寸
  const presetSizes = [
    { name: t("pages.resize.original"), width: originalSize.width, height: originalSize.height },
    { name: t("pages.resize.ios67"), width: 1290, height: 2796 },
    { name: t("pages.resize.ios65"), width: 1242, height: 2688 },
    { name: t("pages.resize.android"), width: 1080, height: 1920 },
    { name: t("pages.resize.playScreenshot"), width: 1024, height: 500 },
    { name: t("pages.resize.playIcon"), width: 512, height: 512 },
  ];

  return (
    <div className="space-y-8">
      {/* 页面标题区域 */}
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("pages.resize.title")}</h1>
        <p className="text-muted-foreground text-lg">
          {t("pages.resize.subtitle")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 左侧: 设置和上传 */}
        <div className="space-y-6 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.resize.upload")}</CardTitle>
              <CardDescription>{t("pages.resize.support")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-colors hover:border-primary/50">
                {imageSrc ? (
                  <div className="space-y-3 w-full">
                    <img
                      src={imageSrc}
                      alt={t("pages.resize.upload")}
                      className="mx-auto h-32 w-32 rounded-lg object-cover shadow-md"
                    />
                    <div className="text-center text-sm text-muted-foreground">
                      {originalSize.width} × {originalSize.height}
                    </div>
                    <Label
                      htmlFor="image-upload"
                      className="cursor-pointer text-center text-sm font-medium text-muted-foreground hover:text-primary"
                    >
                      {t("pages.resize.change")}
                    </Label>
                  </div>
                ) : (
                  <>
                    <Upload className="h-12 w-12 text-muted-foreground mb-4" />
                    <Label
                      htmlFor="image-upload"
                      className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-primary"
                    >
                      {t("pages.resize.uploadHint")}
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
              <CardTitle>{t("pages.resize.dimensions")}</CardTitle>
              <CardDescription>{t("pages.resize.dimensionsDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* 宽度 */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>{t("pages.resize.width")}</Label>
                  <span className="text-sm text-muted-foreground">{width[0]}px</span>
                </div>
                <Slider
                  value={width}
                  onValueChange={setWidth}
                  max={4096}
                  min={1}
                  step={1}
                  className="w-full"
                />
              </div>

              {/* 高度 */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Label>{t("pages.resize.height")}</Label>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0"
                      onClick={() => setLockRatio(!lockRatio)}
                      title={lockRatio ? t("pages.resize.unlock") : t("pages.resize.lock")}
                    >
                      {lockRatio ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                  <span className="text-sm text-muted-foreground">{height[0]}px</span>
                </div>
                <Slider
                  value={height}
                  onValueChange={(value) => {
                    setHeight(value);
                    if (lockRatio) {
                      const newWidth = Math.round(value[0] * aspectRatio);
                      setWidth([newWidth]);
                    }
                  }}
                  max={4096}
                  min={1}
                  step={1}
                  className="w-full"
                  disabled={lockRatio}
                />
              </div>

              {/* 快速重置 */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleReset}
                disabled={!imageSrc}
                className="w-full"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                {t("pages.resize.restore")}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.resize.mode")}</CardTitle>
              <CardDescription>{t("pages.resize.modeDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* 调整模式 */}
              <div className="space-y-2">
                <Label>{t("pages.resize.mode")}</Label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { mode: "fit" as ResizeMode, label: t("pages.resize.fit") },
                    { mode: "fill" as ResizeMode, label: t("pages.resize.fill") },
                    { mode: "stretch" as ResizeMode, label: t("pages.resize.stretch") },
                  ].map((item) => (
                    <Button
                      key={item.mode}
                      size="sm"
                      variant={resizeMode === item.mode ? "default" : "outline"}
                      onClick={() => setResizeMode(item.mode)}
                      className="text-xs"
                    >
                      {item.label}
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {resizeMode === "fit" && t("pages.resize.fitHint")}
                  {resizeMode === "fill" && t("pages.resize.fillHint")}
                  {resizeMode === "stretch" && t("pages.resize.stretchHint")}
                </p>
              </div>

              {/* 输出格式 */}
              <div className="space-y-2">
                <Label>{t("pages.resize.format")}</Label>
                <div className="grid grid-cols-3 gap-2">
                  {["png", "jpg", "webp"].map((format) => (
                    <Button
                      key={format}
                      size="sm"
                      variant={outputFormat === format ? "default" : "outline"}
                      onClick={() => setOutputFormat(format)}
                      className="text-xs uppercase"
                    >
                      {format}
                    </Button>
                  ))}
                </div>
              </div>

              {/* 质量设置 (仅 JPG/WebP) */}
              {outputFormat === "jpg" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>{t("pages.resize.quality")}</Label>
                    <span className="text-sm text-muted-foreground">{quality[0]}%</span>
                  </div>
                  <Slider
                    value={quality}
                    onValueChange={setQuality}
                    max={100}
                    min={1}
                    step={1}
                    className="w-full"
                  />
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.resize.actions")}</CardTitle>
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
                    {t("pages.resize.processing")}
                  </>
                ) : (
                  t("pages.resize.apply")
                )}
              </Button>
              <Button
                onClick={handleDownload}
                disabled={!processedImage}
                variant="outline"
                className="w-full"
              >
                {t("pages.resize.download")}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* 右侧: 预览和预设 */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.resize.presets")}</CardTitle>
              <CardDescription>{t("pages.resize.presetsDesc")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {presetSizes.map((preset) => (
                  <button
                    key={preset.name}
                    onClick={() => {
                      if (preset.width > 0) {
                        setWidth([preset.width]);
                        setHeight([preset.height]);
                      }
                    }}
                    className={`rounded-lg border p-3 text-left transition-colors hover:bg-accent ${
                      width[0] === preset.width && height[0] === preset.height
                        ? "border-primary bg-primary/5"
                        : "border-border"
                    }`}
                    disabled={preset.width === 0}
                  >
                    <div className="text-sm font-medium">{preset.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {preset.width > 0 ? `${preset.width} × ${preset.height}` : t("pages.resize.uploadFirst")}
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="sticky top-6">
            <CardHeader>
              <CardTitle>{t("pages.resize.preview")}</CardTitle>
              <CardDescription>
                {processedImage ? t("pages.resize.result") : t("pages.resize.originalImage")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {error && (
                <div className="mb-4 rounded-lg border border-destructive/50 bg-destructive/10 p-4">
                  <p className="text-sm text-destructive font-medium">❌ {error}</p>
                </div>
              )}

              {processedImage && (
                <div className="mb-4 rounded-lg border border-green-500/50 bg-green-500/10 p-3 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  <p className="text-sm text-green-700 dark:text-green-400">
                    {t("pages.resize.success", { width: width[0], height: height[0] })}
                  </p>
                </div>
              )}

              <div className="flex min-h-[500px] items-center justify-center rounded-lg bg-muted/30 p-8">
                {imageSrc ? (
                  <div className="space-y-4 w-full">
                    <div className="text-center text-sm text-muted-foreground mb-2">
                      {processedImage ? (
                        <>{t("pages.resize.processed", { width: width[0], height: height[0] })}</>
                      ) : (
                        <>{t("pages.resize.originalDims", { width: originalSize.width, height: originalSize.height })}</>
                      )}
                    </div>
                    <img
                      src={processedImage || imageSrc}
                      alt={t("pages.resize.preview")}
                      className="mx-auto max-w-full rounded-lg shadow-lg"
                      style={{ maxHeight: "400px" }}
                    />
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground">
                    <Upload className="mx-auto h-16 w-16 mb-4 opacity-50" />
                    <p>{t("pages.resize.uploadPrompt")}</p>
                  </div>
                )}
              </div>

              {/* 尺寸信息 */}
              {imageSrc && (
                <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                  <div className="rounded-lg border bg-card p-3">
                    <div className="text-muted-foreground">{t("pages.resize.originalSize")}</div>
                    <div className="font-medium">
                      {originalSize.width} × {originalSize.height}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-card p-3">
                    <div className="text-muted-foreground">{t("pages.resize.targetSize")}</div>
                    <div className="font-medium">
                      {width[0]} × {height[0]}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 使用说明 */}
      <Card>
        <CardHeader>
          <CardTitle>{t("pages.resize.usage")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="mb-2 font-medium">{t("pages.resize.modeHelp")}</h4>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                <li><strong>{t("pages.resize.fit")}:</strong> {t("pages.resize.fitExplain")}</li>
                <li><strong>{t("pages.resize.fill")}:</strong> {t("pages.resize.fillExplain")}</li>
                <li><strong>{t("pages.resize.stretch")}:</strong> {t("pages.resize.stretchExplain")}</li>
              </ul>
            </div>
            <div>
              <h4 className="mb-2 font-medium">{t("pages.resize.tips")}</h4>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                <li>{t("pages.resize.tipLock")}</li>
                <li>{t("pages.resize.tipPreset")}</li>
                <li>{t("pages.resize.tipFormat")}</li>
                <li>{t("pages.resize.tipWebp")}</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 下载弹窗 */}
      <DownloadDialog
        open={downloadDialogOpen}
        onOpenChange={setDownloadDialogOpen}
        options={downloadOptions}
      />
    </div>
  );
}
