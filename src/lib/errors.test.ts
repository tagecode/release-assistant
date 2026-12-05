import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { localizeError, parseAppError } from "@/lib/errors";

const keyEcho = ((key: string) => key) as TFunction;

describe("parseAppError", () => {
  it("splits coded backend errors", () => {
    expect(parseAppError("FILE_NOT_FOUND: 文件不存在")).toEqual({
      code: "FILE_NOT_FOUND",
      detail: "文件不存在",
    });
  });

  it("reads Error.message", () => {
    expect(parseAppError(new Error("APK_PARSE: bad manifest")).code).toBe("APK_PARSE");
  });

  it("falls back to UNKNOWN", () => {
    expect(parseAppError("something odd")).toEqual({
      code: "UNKNOWN",
      detail: "something odd",
    });
  });
});

describe("localizeError", () => {
  it("maps known codes to translation keys", () => {
    expect(localizeError("FILE_NOT_FOUND: x", keyEcho)).toBe("errors.codes.FILE_NOT_FOUND");
  });

  it("falls back to the generic error key", () => {
    expect(localizeError("not coded", keyEcho)).toBe("errors.unknown");
  });
});
