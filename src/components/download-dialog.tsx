import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download, FolderOpen, FileImage, CheckCircle2, Loader2 } from "lucide-react";
import { useToast } from "@/components/toast";
import { localizeError } from "@/lib/errors";

export interface DownloadOptions {
  fileName: string;
  fileData: Uint8Array;
  filters: Array<{ name: string; extensions: string[] }>;
  preview?: string; // base64 预览图
}

interface DownloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: DownloadOptions | null;
}

export function DownloadDialog({ open, onOpenChange, options }: DownloadDialogProps) {
  const { t } = useTranslation();
  const [fileName, setFileName] = useState("");
  const [savePath, setSavePath] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  // 当 options 改变时更新文件名
  useEffect(() => {
    if (options) {
      setFileName(options.fileName);
      setSavePath("");
      setShowSuccess(false);
    }
  }, [options]);

  const handleSelectPath = async () => {
    try {
      const filePath = await save({
        filters: options?.filters || [],
        defaultPath: fileName,
      });

      if (filePath) {
        setSavePath(filePath);
      }
    } catch (error) {
      console.error(t("pages.download.selectPathFailed"), error);
      toast(localizeError(error, t), "error");
    }
  };

  const handleDownload = async () => {
    if (!options || !savePath) return;

    setIsSaving(true);
    setError(null);
    try {
      await invoke("write_file", {
        path: savePath,
        contents: Array.from(options.fileData),
      });

      setShowSuccess(true);
      toast(t("pages.download.saved"), "success");
      setTimeout(() => {
        onOpenChange(false);
        setShowSuccess(false);
      }, 1500);
    } catch (error) {
      console.error(t("pages.download.saveFailed"), error);
      setError(localizeError(error, t));
      toast(localizeError(error, t), "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleFileNameChange = (value: string) => {
    setFileName(value);
    // 如果已经有保存路径，同时更新保存路径
    if (savePath) {
      const pathParts = savePath.split(/[/\\]/);
      pathParts[pathParts.length - 1] = value;
      setSavePath(pathParts.join("/"));
    }
  };

  if (!options) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" />
            {t("pages.download.title")}
          </DialogTitle>
          <DialogDescription>
            {t("pages.download.desc")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-4">
          {/* 文件预览 */}
          {options.preview && (
            <div className="flex justify-center rounded-lg border bg-muted/50 p-4">
              <img
                src={options.preview}
                alt={t("pages.download.previewAlt")}
                className="max-h-32 max-w-full rounded object-contain"
              />
            </div>
          )}

          {/* 文件名输入 */}
          <div className="space-y-2">
            <Label htmlFor="filename">{t("pages.download.fileName")}</Label>
            <div className="flex items-center gap-2">
              <FileImage className="h-4 w-4 text-muted-foreground" />
              <Input
                id="filename"
                value={fileName}
                onChange={(e) => handleFileNameChange(e.target.value)}
                placeholder={t("pages.download.placeholder")}
                className="flex-1"
              />
            </div>
          </div>

          {/* 保存路径 */}
          <div className="space-y-2">
            <Label htmlFor="savepath">{t("pages.download.savePath")}</Label>
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-muted-foreground shrink-0" />
              <Input
                id="savepath"
                value={savePath || t("pages.download.notSelected")}
                readOnly
                placeholder={t("pages.download.chooseHint")}
                className="flex-1 text-muted-foreground"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSelectPath}
                className="shrink-0"
              >
                {t("pages.download.browse")}
              </Button>
            </div>
          </div>

          {/* 成功提示 */}
          {showSuccess && (
            <div className="flex items-center gap-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-950 dark:text-green-400">
              <CheckCircle2 className="h-4 w-4" />
              {t("pages.download.success")}
            </div>
          )}
        </div>

        {error && (
          <p className="px-6 pb-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            {t("pages.download.cancel")}
          </Button>
          <Button
            onClick={handleDownload}
            disabled={!savePath || isSaving || showSuccess}
            className="min-w-[100px]"
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t("pages.download.saving")}
              </>
            ) : showSuccess ? (
              <>
                <CheckCircle2 className="mr-2 h-4 w-4" />
                {t("pages.download.saved")}
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                {t("pages.download.save")}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
