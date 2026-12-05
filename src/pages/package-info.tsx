import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { localizeError } from "@/lib/errors";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import {
  FileUp,
  Copy,
  CheckCircle2,
  Loader2,
  X,
  Info,
  Square,
} from "lucide-react";

interface FileInfo {
  file_name: string;
  file_extension: string;
  file_size: number;
  file_size_readable: string;
  file_path: string;
  modified_at: number;
  md5: string;
  sha1: string;
  sha256: string;
}

interface HashProgress {
  request_id: string;
  processed: number;
  total: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function PackageInfoPage() {
  const { t } = useTranslation();
  const [selectedFilePath, setSelectedFilePath] = useState<string>("");
  const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [progress, setProgress] = useState<HashProgress | null>(null);
  const [error, setError] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const activeRequest = useRef<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<HashProgress>("hash-progress", (event) => {
      if (event.payload.request_id === activeRequest.current) {
        setProgress(event.payload);
      }
    }).then((dispose) => {
      unlisten = dispose;
    });
    return () => unlisten?.();
  }, []);

  const handleSelectFile = async () => {
    try {
      const selected = await open({
        multiple: false,
        directory: false,
        title: t("pages.fileInfo.selectTitle"),
      });

      if (selected && typeof selected === "string") {
        setSelectedFilePath(selected);
        setFileInfo(null);
        setProgress(null);
        setError("");
      }
    } catch (err) {
      console.error(t("pages.fileInfo.selectFailed"), err);
    }
  };

  const handleGetFileInfo = async () => {
    if (!selectedFilePath) return;

    const requestId =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    activeRequest.current = requestId;
    setLoading(true);
    setCancelling(false);
    setError("");
    setProgress({ request_id: requestId, processed: 0, total: 0 });

    try {
      const info = await invoke<FileInfo>("get_file_info", {
        filePath: selectedFilePath,
        requestId,
      });
      setFileInfo(info);
    } catch (err) {
      setError(localizeError(err, t));
    } finally {
      if (activeRequest.current === requestId) {
        activeRequest.current = null;
      }
      setLoading(false);
      setCancelling(false);
    }
  };

  const handleCancel = async () => {
    const requestId = activeRequest.current;
    if (!requestId) return;
    setCancelling(true);
    try {
      await invoke("cancel_hash", { requestId });
    } catch (err) {
      setError(localizeError(err, t));
      setCancelling(false);
    }
  };

  const handleCopyJson = async () => {
    if (!fileInfo) return;

    try {
      const jsonString = JSON.stringify(fileInfo, null, 2);
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error(t("pages.fileInfo.copyFailed"), err);
    }
  };

  const handleClear = () => {
    setSelectedFilePath("");
    setFileInfo(null);
    setProgress(null);
    setError("");
    setCopied(false);
  };

  const percent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("pages.fileInfo.title")}</h1>
        <p className="text-muted-foreground text-lg">
          {t("pages.fileInfo.subtitle")}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-8 shadow-sm">
        <div className="space-y-6">
          <div>
            <h2 className="text-xl font-semibold mb-4">{t("pages.fileInfo.selectTitle")}</h2>
            <div className="flex gap-4 items-center flex-wrap">
              <Button
                onClick={handleSelectFile}
                variant="outline"
                className="gap-2"
                disabled={loading}
              >
                <FileUp className="h-4 w-4" />
                {t("pages.fileInfo.selectFile")}
              </Button>
              <Button
                onClick={handleGetFileInfo}
                disabled={!selectedFilePath || loading}
                className="gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("pages.fileInfo.calculating")}
                  </>
                ) : (
                  <>
                    <Info className="h-4 w-4" />
                    {t("pages.fileInfo.getInfo")}
                  </>
                )}
              </Button>
              {loading && (
                <Button
                  onClick={handleCancel}
                  disabled={cancelling}
                  variant="outline"
                  className="gap-2"
                >
                  <Square className="h-4 w-4" />
                  {cancelling ? t("pages.fileInfo.cancelling") : t("pages.fileInfo.cancel")}
                </Button>
              )}
              {(selectedFilePath || fileInfo) && (
                <Button
                  onClick={handleClear}
                  disabled={loading}
                  variant="outline"
                  className="gap-2"
                >
                  <X className="h-4 w-4" />
                  {t("pages.fileInfo.clear")}
                </Button>
              )}
            </div>
          </div>

          {selectedFilePath && (
            <div className="rounded-md bg-muted p-4">
              <p className="text-sm text-muted-foreground mb-1">
                {t("pages.fileInfo.selected")}
              </p>
              <p className="text-sm font-mono break-all">{selectedFilePath}</p>
            </div>
          )}

          {loading && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm text-muted-foreground">
                <span>
                  {progress && progress.total > 0
                    ? `${formatBytes(progress.processed)} / ${formatBytes(progress.total)}`
                    : t("pages.fileInfo.readingSize")}
                </span>
                <span>{percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
              {error}
            </div>
          )}
        </div>
      </div>

      {fileInfo && (
        <div className="rounded-lg border bg-card p-8 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">{t("pages.fileInfo.resultTitle")}</h2>
            <Button
              onClick={handleCopyJson}
              variant="outline"
              size="sm"
              className="gap-2"
            >
              {copied ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  {t("pages.fileInfo.copied")}
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  {t("pages.fileInfo.copyJson")}
                </>
              )}
            </Button>
          </div>

          <div className="rounded-md bg-muted p-4 font-mono text-sm overflow-x-auto">
            <pre className="whitespace-pre-wrap break-all">
              {JSON.stringify(fileInfo, null, 2)}
            </pre>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {t("pages.fileInfo.fileName")}
              </p>
              <p className="font-mono text-sm break-all">{fileInfo.file_name}</p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {t("pages.fileInfo.extension")}
              </p>
              <p className="font-mono text-sm">
                {fileInfo.file_extension || t("pages.fileInfo.none")}
              </p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {t("pages.fileInfo.size")}
              </p>
              <p className="font-mono text-sm">
                {fileInfo.file_size_readable} ({fileInfo.file_size} bytes)
              </p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {t("pages.fileInfo.path")}
              </p>
              <p className="font-mono text-xs break-all">{fileInfo.file_path}</p>
            </div>
            <div className="rounded-md border p-4">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {t("pages.fileInfo.modified")}
              </p>
              <p className="font-mono text-sm">
                {fileInfo.modified_at > 0
                  ? new Date(fileInfo.modified_at * 1000).toLocaleString()
                  : t("pages.fileInfo.unknown")}
              </p>
            </div>
            <div className="rounded-md border p-4 md:col-span-2">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                MD5
              </p>
              <p className="font-mono text-xs break-all">{fileInfo.md5}</p>
            </div>
            <div className="rounded-md border p-4 md:col-span-2">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                SHA1
              </p>
              <p className="font-mono text-xs break-all">{fileInfo.sha1}</p>
            </div>
            <div className="rounded-md border p-4 md:col-span-2">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                SHA256
              </p>
              <p className="font-mono text-xs break-all">{fileInfo.sha256}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
