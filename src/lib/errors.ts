import i18n from "@/i18n";
import type { TFunction } from "i18next";

export interface ParsedAppError {
  code: string;
  detail: string;
}

const CODE_PATTERN = /^([A-Z][A-Z0-9_]+):\s*([\s\S]*)$/;

/**
 * Tauri rejects with a string for `Result<_, String>` commands. Backend errors
 * are formatted as `CODE: detail`; everything else is treated as unknown.
 */
export function parseAppError(error: unknown): ParsedAppError {
  const raw =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : String(error ?? "");

  const match = raw.match(CODE_PATTERN);
  if (match) {
    return { code: match[1], detail: match[2].trim() };
  }
  return { code: "UNKNOWN", detail: raw.trim() };
}

/**
 * Maps a backend error to a translated, user-facing message. Technical detail
 * is intentionally not rendered in the primary message; callers can show it in
 * an expandable diagnostics area if needed.
 */
export function localizeError(
  error: unknown,
  t: TFunction,
): string {
  const { code } = parseAppError(error);
  const key = `errors.codes.${code}`;
  if (i18n.exists(key)) {
    return t(key);
  }
  return t("errors.unknown");
}
