#!/usr/bin/env bash
# Compare the committed APK fixtures with the Android build-tools oracle.
# Requires: aapt2 and apksigner from Android build-tools.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FIXTURES="$ROOT/tests/fixtures/apk"
AAPT2="${AAPT2:-aapt2}"
APKSIGNER="${APKSIGNER:-apksigner}"

command -v "$AAPT2" >/dev/null || { echo "aapt2 not on PATH" >&2; exit 1; }
command -v "$APKSIGNER" >/dev/null || { echo "apksigner not on PATH" >&2; exit 1; }

badging="$("$AAPT2" dump badging "$FIXTURES/signed-v2.apk")"
grep -q "package: name='com.example.fixture' versionCode='7' versionName='1.2.3'" <<<"$badging"
grep -q "minSdkVersion:'24'" <<<"$badging"
grep -q "targetSdkVersion:'36'" <<<"$badging"
grep -q "application-label:'Fixture App'" <<<"$badging"

for pair in "signed-v2.apk v2" "signed-v3.apk v3" "expired.apk v2"; do
  set -- $pair
  report="$("$APKSIGNER" verify -v "$FIXTURES/$1")"
  grep -q "Verified using $2 scheme" <<<"$report"
  grep -q ": true" <<<"$(grep "Verified using $2 scheme" <<<"$report")"
done

if "$APKSIGNER" verify "$FIXTURES/unsigned.apk" >/dev/null 2>&1; then
  echo "unsigned.apk unexpectedly verifies" >&2
  exit 1
fi
if "$APKSIGNER" verify "$FIXTURES/tampered.apk" >/dev/null 2>&1; then
  echo "tampered.apk unexpectedly verifies" >&2
  exit 1
fi
if "$APKSIGNER" verify "$FIXTURES/corrupted.apk" >/dev/null 2>&1; then
  echo "corrupted.apk unexpectedly verifies" >&2
  exit 1
fi

echo "fixture oracle checks passed"
