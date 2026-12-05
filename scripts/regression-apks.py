#!/usr/bin/env python3
"""Compare Release Assistant's APK report with aapt2 and apksigner.

Usage:
    ./scripts/regression-apks.py /path/to/apk-dir
    ./scripts/regression-apks.py /path/to/apk-dir --min-samples 20

The inspect binary is built on demand with `cargo build --example inspect_apk`.
APKs are never modified.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path


def find_sdk_tool(name: str) -> str | None:
    roots = [
        os.environ.get("ANDROID_HOME"),
        os.environ.get("ANDROID_SDK_ROOT"),
        str(Path.home() / "Library/Android/sdk"),
        str(Path.home() / "Android/Sdk"),
    ]
    candidates: list[Path] = []
    for root in filter(None, roots):
        build_tools = Path(root) / "build-tools"
        if not build_tools.is_dir():
            continue
        for version in build_tools.iterdir():
            tool = version / name
            if tool.is_file():
                candidates.append(tool)
    if candidates:
        # Prefer the lexicographically latest build-tools version.
        return str(sorted(candidates)[-1])
    return shutil.which(name)


def run(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, capture_output=True, text=True)


def parse_badging(text: str) -> dict:
    data: dict = {
        "permissions": set(),
        "architectures": set(),
    }
    package = re.search(
        r"package: name='([^']*)' versionCode='([^']*)' versionName='([^']*)'"
        r"(?: compileSdkVersion='([^']*)')?",
        text,
    )
    if package:
        data["package_name"] = package.group(1)
        data["version_code"] = package.group(2)
        data["version_name"] = package.group(3)
        data["compile_sdk"] = package.group(4)

    for key, pattern in (
        ("min_sdk", r"sdkVersion:'([^']*)'"),
        ("target_sdk", r"targetSdkVersion:'([^']*)'"),
        ("label", r"application-label:'([^']*)'"),
    ):
        match = re.search(pattern, text)
        if match:
            data[key] = match.group(1)

    native = re.search(r"native-code: (.+)", text)
    if native:
        data["architectures"] = set(re.findall(r"'([^']+)'", native.group(1)))

    for match in re.finditer(r"uses-permission(?:-sdk-\d+)?: name='([^']*)'", text):
        data["permissions"].add(match.group(1))

    return data


def parse_apksigner(text: str) -> dict:
    data: dict = {"schemes": {}, "certificates": []}
    if "DOES NOT VERIFY" in text:
        return data

    for version, pattern in (
        ("v1", r"Verified using v1 scheme[^:]*: (true|false)"),
        ("v2", r"Verified using v2 scheme[^:]*: (true|false)"),
        ("v3", r"Verified using v3 scheme[^:]*: (true|false)"),
        ("v3.1", r"Verified using v3\.1 scheme[^:]*: (true|false)"),
        ("v4", r"Verified using v4 scheme[^:]*: (true|false)"),
    ):
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            data["schemes"][version] = match.group(1).lower() == "true"

    sha1 = re.findall(r"Signer #\d+ certificate SHA-1 digest: ([0-9a-fA-F]+)", text)
    sha256 = re.findall(
        r"Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]+)", text
    )
    for index, digest in enumerate(sha1):
        data["certificates"].append(
            {
                "sha1": digest.lower(),
                "sha256": sha256[index].lower() if index < len(sha256) else None,
            }
        )
    return data


def compare(apk: Path, report: dict, badging: dict, signature: dict) -> list[str]:
    diffs: list[str] = []
    package = report.get("package", {})

    fields = {
        "package_name": "package_name",
        "version_code": "version_code",
        "version_name": "version_name",
        "min_sdk": "min_sdk_version",
        "target_sdk": "target_sdk_version",
        "compile_sdk": "compile_sdk_version",
        "label": "app_name",
    }
    for expected_key, actual_key in fields.items():
        expected = badging.get(expected_key)
        if expected is None:
            continue
        actual = package.get(actual_key)
        if actual != expected:
            diffs.append(f"{actual_key}: tool={expected!r} ours={actual!r}")

    expected_permissions = badging.get("permissions", set())
    actual_permissions = set(package.get("permissions", []))
    if expected_permissions != actual_permissions:
        missing = sorted(expected_permissions - actual_permissions)
        extra = sorted(actual_permissions - expected_permissions)
        if missing:
            diffs.append(f"permissions missing: {missing[:5]}")
        if extra:
            diffs.append(f"permissions extra: {extra[:5]}")

    expected_architectures = badging.get("architectures", set())
    actual_architectures = set(package.get("architectures", []))
    if expected_architectures != actual_architectures:
        diffs.append(
            f"architectures: tool={sorted(expected_architectures)} "
            f"ours={sorted(actual_architectures)}"
        )

    if signature:
        ours = report.get("signature") or {}
        ours_schemes = {
            item.get("version"): item.get("verified") for item in ours.get("schemes", [])
        }
        for version, expected in signature.get("schemes", {}).items():
            actual = ours_schemes.get(version)
            if actual is not None and actual != expected:
                diffs.append(
                    f"signature {version}: tool={expected} ours={actual}"
                )

        ours_certs = ours.get("certificates", [])
        expected_certs = signature.get("certificates", [])
        if expected_certs:
            if not ours_certs:
                diffs.append("certificate: tool has signer, ours has none")
            else:
                for key in ("sha1", "sha256"):
                    expected = expected_certs[0].get(key)
                    actual = ours_certs[0].get(key)
                    if expected and actual != expected:
                        diffs.append(
                            f"certificate {key}: tool={expected} ours={actual}"
                        )

    return diffs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--min-samples", type=int, default=0)
    parser.add_argument("--json-out", type=Path)
    args = parser.parse_args()

    if not args.directory.is_dir():
        print(f"not a directory: {args.directory}", file=sys.stderr)
        return 2

    aapt2 = find_sdk_tool("aapt2")
    apksigner = find_sdk_tool("apksigner")
    if not aapt2 or not apksigner:
        print("aapt2/apksigner not found; set ANDROID_HOME or PATH", file=sys.stderr)
        return 2

    root = Path(__file__).resolve().parent.parent
    build = run(
        [
            "cargo",
            "build",
            "--quiet",
            "--example",
            "inspect_apk",
            "--manifest-path",
            str(root / "src-tauri" / "Cargo.toml"),
        ]
    )
    if build.returncode != 0:
        print(build.stderr, file=sys.stderr)
        return 2
    inspect = root / "src-tauri" / "target" / "debug" / "examples" / "inspect_apk"

    apks = sorted(args.directory.rglob("*.apk"))
    if not apks:
        print(f"no APKs under {args.directory}", file=sys.stderr)
        return 2

    results = []
    failed = 0
    for apk in apks:
        inspected = run([str(inspect), str(apk)])
        if inspected.returncode != 0:
            print(f"[ERROR] {apk.name}: {inspected.stderr.strip()}")
            failed += 1
            continue
        report = json.loads(inspected.stdout)
        badging_text = run([aapt2, "dump", "badging", str(apk)]).stdout
        signer_text = run([apksigner, "verify", "--print-certs", str(apk)]).stdout
        badging = parse_badging(badging_text)
        signature = parse_apksigner(signer_text)
        diffs = compare(apk, report, badging, signature)
        results.append(
            {
                "apk": apk.name,
                "diffs": diffs,
                "signature_error": report.get("signature_error"),
            }
        )
        if diffs:
            failed += 1
            print(f"[DIFF] {apk.name}")
            for diff in diffs:
                print(f"  - {diff}")
        else:
            print(
                f"[OK] {apk.name}: {report['package']['package_name']} "
                f"{report['package']['version_name']} ({report['package']['version_code']})"
            )

    print(f"\n{len(apks) - failed}/{len(apks)} APKs match aapt2/apksigner")
    if len(apks) < args.min_samples:
        print(
            f"only {len(apks)} samples; release gate needs {args.min_samples}",
            file=sys.stderr,
        )
        failed += 1

    if args.json_out:
        args.json_out.write_text(
            json.dumps({"results": results, "samples": len(apks)}, indent=2)
            + "\n"
        )

    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
