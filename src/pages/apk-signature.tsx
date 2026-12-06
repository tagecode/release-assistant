import { useState } from "react";
import { useTranslation } from "react-i18next";
import { localizeError } from "@/lib/errors";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Upload,
  FileText,
  Shield,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Copy,
  Bug,
  AlertTriangle,
} from "lucide-react";

interface SchemeInfo {
  version: string;
  present: boolean;
  verified: boolean;
  details?: string;
}

interface CertificateInfo {
  subject: string;
  issuer: string;
  valid_from: string;
  valid_to: string;
  signature_algorithm: string;
  sha1: string;
  sha256: string;
  is_debug: boolean;
  expired: boolean;
  not_yet_valid: boolean;
}

interface ApkSignatureResult {
  file_name: string;
  file_size: string;
  verified: boolean;
  schemes: SchemeInfo[];
  certificates: CertificateInfo[];
  warnings: string[];
  errors: string[];
}

const WARNING_PREVIEW = 5;

function fingerprint(value: string) {
  return value.match(/.{1,2}/g)?.join(":") ?? value;
}

export function ApkSignaturePage() {
  const { t } = useTranslation();
  const [apkPath, setApkPath] = useState("");
  const [result, setResult] = useState<ApkSignatureResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [showAllWarnings, setShowAllWarnings] = useState(false);

  const handleSelectFile = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "APK", extensions: ["apk"] }],
      });
      if (selected && typeof selected === "string") {
        setApkPath(selected);
        setResult(null);
        setError(null);
      }
    } catch (err) {
      console.error(t("pages.signature.selectFailed"), err);
    }
  };

  const handleCheck = async () => {
    if (!apkPath) return;
    setIsChecking(true);
    setError(null);
    try {
      const signatureResult = await invoke<ApkSignatureResult>(
        "verify_apk_signature",
        { apkPath }
      );
      setResult(signatureResult);
      setShowAllWarnings(false);
    } catch (err) {
      console.error(t("pages.signature.checkFailed"), err);
      setError(localizeError(err, t));
    } finally {
      setIsChecking(false);
    }
  };

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch (err) {
      console.error(t("pages.signature.copyFailed"), err);
    }
  };

  const debugCert = result?.certificates.some((cert) => cert.is_debug);
  const expiredCert = result?.certificates.some(
    (cert) => cert.expired || cert.not_yet_valid,
  );
  const warnings = result?.warnings ?? [];
  const visibleWarnings = showAllWarnings
    ? warnings
    : warnings.slice(0, WARNING_PREVIEW);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{t("pages.signature.title")}</h1>
        <p className="text-muted-foreground text-lg">
          {t("pages.signature.subtitle")}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.signature.selectTitle")}</CardTitle>
              <CardDescription>{t("pages.signature.privacy")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button onClick={handleSelectFile} variant="outline" className="w-full">
                <Upload className="mr-2 h-4 w-4" />
                {t("pages.signature.selectFile")}
              </Button>

              {apkPath && (
                <div className="rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-start gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {apkPath.split(/[/\\]/).pop()}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {apkPath}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <Button
                onClick={handleCheck}
                disabled={!apkPath || isChecking}
                className="w-full"
              >
                {isChecking ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    {t("pages.signature.checking")}
                  </>
                ) : (
                  <>
                    <Shield className="mr-2 h-4 w-4" />
                    {t("pages.signature.start")}
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("pages.signature.schemeInfo")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3 text-sm text-muted-foreground">
                <div>
                  <p className="font-medium text-foreground">{t("pages.signature.v1Title")}</p>
                  <p>{t("pages.signature.v1")}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">{t("pages.signature.v2Title")}</p>
                  <p>{t("pages.signature.v2")}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">{t("pages.signature.v3Title")}</p>
                  <p>{t("pages.signature.v3")}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">{t("pages.signature.v31Title")}</p>
                  <p>{t("pages.signature.v31")}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">{t("pages.signature.v4Title")}</p>
                  <p>{t("pages.signature.v4")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("pages.signature.result")}</CardTitle>
              <CardDescription>
                {result ? t("pages.signature.done", { name: result.file_name }) : t("pages.signature.waiting")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {error && (
                <div className="mb-6 rounded-lg border border-destructive/50 bg-destructive/10 p-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 h-5 w-5 text-destructive" />
                    <div>
                      <div className="font-medium text-destructive">{t("pages.signature.failed")}</div>
                      <div className="mt-1 text-sm text-destructive/80">{error}</div>
                    </div>
                  </div>
                </div>
              )}

              {!result && !error && (
                <div className="flex min-h-[400px] items-center justify-center rounded-lg bg-muted/30 p-8">
                  <div className="text-center text-muted-foreground">
                    <Shield className="mx-auto mb-4 h-16 w-16 opacity-50" />
                    <p>{t("pages.signature.empty")}</p>
                  </div>
                </div>
              )}

              {result && (
                <div className="space-y-6">
                  <div
                    className={`rounded-lg border p-5 ${
                      result.verified
                        ? "border-green-500/50 bg-green-500/5"
                        : "border-destructive/50 bg-destructive/5"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      {result.verified ? (
                        <CheckCircle2 className="mt-0.5 h-6 w-6 text-green-500" />
                      ) : (
                        <XCircle className="mt-0.5 h-6 w-6 text-destructive" />
                      )}
                      <div>
                        <div className="text-lg font-semibold">
                          {result.verified ? t("pages.signature.valid") : t("pages.signature.invalid")}
                        </div>
                        <div className="mt-1 text-sm text-muted-foreground">
                          {result.verified
                            ? t("pages.signature.validDesc")
                            : t("pages.signature.invalidDesc")}
                        </div>
                      </div>
                    </div>
                  </div>

                  {debugCert && (
                    <div className="rounded-lg border border-orange-500/50 bg-orange-500/10 p-4">
                      <div className="flex items-start gap-3">
                        <Bug className="mt-0.5 h-5 w-5 text-orange-600" />
                        <div>
                          <div className="font-medium text-orange-700">
                            {t("pages.signature.debug")}
                          </div>
                          <div className="mt-1 text-sm text-orange-700/80">
                            {t("pages.signature.debugDesc")}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {expiredCert && (
                    <div className="rounded-lg border border-orange-500/50 bg-orange-500/10 p-4">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 h-5 w-5 text-orange-600" />
                        <div>
                          <div className="font-medium text-orange-700">
                            {t("pages.signature.certExpired")}
                          </div>
                          <div className="mt-1 text-sm text-orange-700/80">
                            {t("pages.signature.certExpiredDesc")}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div className="rounded-lg border bg-card p-4">
                      <div className="text-sm text-muted-foreground">{t("pages.signature.fileName")}</div>
                      <div className="truncate font-medium">{result.file_name}</div>
                    </div>
                    <div className="rounded-lg border bg-card p-4">
                      <div className="text-sm text-muted-foreground">{t("pages.signature.fileSize")}</div>
                      <div className="font-medium">{result.file_size}</div>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-4 text-lg font-semibold">{t("pages.signature.schemes")}</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {result.schemes.map((scheme) => (
                        <div
                          key={scheme.version}
                          className={`rounded-lg border p-4 ${
                            scheme.verified
                              ? "border-green-500/40 bg-green-500/5"
                              : scheme.present
                                ? "border-destructive/40 bg-destructive/5"
                                : "bg-muted/20"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {scheme.verified ? (
                              <CheckCircle2 className="h-4 w-4 text-green-500" />
                            ) : scheme.present ? (
                              <XCircle className="h-4 w-4 text-destructive" />
                            ) : (
                              <AlertCircle className="h-4 w-4 text-muted-foreground" />
                            )}
                            <span className="font-medium">{scheme.version}</span>
                            <span className="ml-auto text-xs text-muted-foreground">
                              {scheme.verified
                                ? t("pages.signature.verified")
                                : scheme.present
                                  ? t("pages.signature.verifyFailed")
                                  : t("pages.signature.unused")}
                            </span>
                          </div>
                          {scheme.details && (
                            <p className="mt-2 text-xs text-muted-foreground">
                              {scheme.details}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-4 text-lg font-semibold">{t("pages.signature.certs")}</h3>
                    {result.certificates.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t("pages.signature.noCerts")}</p>
                    ) : (
                      <div className="space-y-4">
                        {result.certificates.map((certificate, index) => (
                          <div
                            key={`${certificate.sha256}-${index}`}
                            className="rounded-lg border bg-card p-4"
                          >
                            <div className="mb-3 flex items-center gap-2">
                              <Shield className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium">
                                {t("pages.signature.cert", { index: index + 1 })}
                              </span>
                              {certificate.is_debug && (
                                <span className="rounded bg-orange-500/10 px-2 py-0.5 text-xs text-orange-600">
                                  Debug
                                </span>
                              )}
                            </div>
                            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">{t("pages.signature.subject")}</dt>
                                <dd className="break-all font-mono text-xs">
                                  {certificate.subject}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">{t("pages.signature.issuer")}</dt>
                                <dd className="break-all font-mono text-xs">
                                  {certificate.issuer}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground">{t("pages.signature.validity")}</dt>
                                <dd className="text-xs">
                                  {t("pages.signature.validityRange", { from: certificate.valid_from, to: certificate.valid_to })}
                                  {certificate.expired && (
                                    <span className="ml-2 rounded bg-orange-500/10 px-1.5 py-0.5 text-[11px] text-orange-700">
                                      {t("pages.signature.certExpiredBadge")}
                                    </span>
                                  )}
                                  {certificate.not_yet_valid && (
                                    <span className="ml-2 rounded bg-orange-500/10 px-1.5 py-0.5 text-[11px] text-orange-700">
                                      {t("pages.signature.certNotYetValidBadge")}
                                    </span>
                                  )}
                                </dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground">{t("pages.signature.algorithm")}</dt>
                                <dd className="font-mono text-xs">
                                  {certificate.signature_algorithm}
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">SHA-256</dt>
                                <dd className="flex items-start gap-2">
                                  <code className="break-all text-xs">
                                    {fingerprint(certificate.sha256)}
                                  </code>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 shrink-0"
                                    onClick={() =>
                                      copy("SHA-256", certificate.sha256)
                                    }
                                    aria-label={t("pages.signature.copySha256")}
                                  >
                                    <Copy className="h-3 w-3" />
                                  </Button>
                                </dd>
                              </div>
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">SHA-1</dt>
                                <dd className="flex items-start gap-2">
                                  <code className="break-all text-xs">
                                    {fingerprint(certificate.sha1)}
                                  </code>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 shrink-0"
                                    onClick={() =>
                                      copy("SHA-1", certificate.sha1)
                                    }
                                    aria-label={t("pages.signature.copySha1")}
                                  >
                                    <Copy className="h-3 w-3" />
                                  </Button>
                                </dd>
                              </div>
                            </dl>
                          </div>
                        ))}
                      </div>
                    )}
                    {copied && (
                      <p className="mt-2 text-xs text-green-600">
                        {t("pages.signature.copiedFingerprint", { label: copied.toUpperCase() })}
                      </p>
                    )}
                  </div>

                  {warnings.length > 0 && (
                    <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4">
                      <div className="mb-3 flex items-start gap-3">
                        <AlertCircle className="mt-0.5 h-5 w-5 text-yellow-600" />
                        <div className="font-medium text-yellow-700">
                          {t("pages.signature.warnings", { count: warnings.length })}
                        </div>
                      </div>
                      <ul className="ml-8 space-y-1 text-sm text-yellow-700/80">
                        {visibleWarnings.map((warning, index) => (
                          <li key={index} className="list-disc break-all">
                            {warning}
                          </li>
                        ))}
                      </ul>
                      {warnings.length > WARNING_PREVIEW && (
                        <Button
                          variant="link"
                          size="sm"
                          className="ml-6 mt-1 h-auto p-0 text-yellow-700"
                          onClick={() => setShowAllWarnings((value) => !value)}
                        >
                          {showAllWarnings
                            ? t("pages.signature.collapse")
                            : t("pages.signature.showAll", { count: warnings.length })}
                        </Button>
                      )}
                    </div>
                  )}

                  {result.errors.length > 0 && (
                    <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-4">
                      <div className="mb-3 flex items-start gap-3">
                        <XCircle className="mt-0.5 h-5 w-5 text-destructive" />
                        <div className="font-medium text-destructive">
                          {t("pages.signature.errors", { count: result.errors.length })}
                        </div>
                      </div>
                      <ul className="ml-8 space-y-1 text-sm text-destructive/80">
                        {result.errors.map((err, index) => (
                          <li key={index} className="list-disc break-all">
                            {err}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
