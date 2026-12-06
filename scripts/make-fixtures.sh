#!/usr/bin/env bash
# Build small, self-contained APK fixtures for the parser/signature regression suite.
# Requires: Android SDK build-tools (aapt2, apksigner) and a JDK (for apksigner).
# The fixtures are generated from scratch, so they carry no third-party content.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
BUILD_TOOLS="$(find "$SDK/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -1)"
ANDROID_JAR="$(find "$SDK/platforms" -maxdepth 2 -name android.jar | sort -V | tail -1)"
AAPT2="$BUILD_TOOLS/aapt2"
APKSIGNER="$BUILD_TOOLS/apksigner"

[ -x "$AAPT2" ] || { echo "aapt2 not found under $SDK" >&2; exit 1; }
[ -x "$APKSIGNER" ] || { echo "apksigner not found under $SDK" >&2; exit 1; }
[ -f "$ANDROID_JAR" ] || { echo "android.jar not found under $SDK" >&2; exit 1; }

OUT="$ROOT/tests/fixtures/apk"
WORK="$(mktemp -d)"
KS="$WORK/fixture.keystore"
EXPIRED_KS="$WORK/expired.keystore"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT"

keytool -genkeypair -keystore "$KS" -storetype PKCS12 \
  -storepass android -keypass android -alias fixture \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Fixture, O=Release Assistant, C=US" >/dev/null

# Certificate deliberately expired in 2020, for the "expired cert" regression.
keytool -genkeypair -keystore "$EXPIRED_KS" -storetype PKCS12 \
  -storepass android -keypass android -alias expired \
  -keyalg RSA -keysize 2048 -validity 1 \
  -startdate "2020/01/01 00:00:00" \
  -dname "CN=Expired Fixture, O=Release Assistant, C=US" >/dev/null

# 1x1 transparent PNG; enough for aapt2 to package an icon resource.
python3 - "$WORK/icon.png" <<'PY'
import base64, sys
with open(sys.argv[1], "wb") as f:
    f.write(base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk"
        "YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="))
PY

mkdir -p "$WORK/res/values" "$WORK/res/mipmap-hdpi" "$WORK/res/drawable" \
  "$WORK/res/mipmap-anydpi-v26"
cp "$WORK/icon.png" "$WORK/res/mipmap-hdpi/ic_launcher.png"
cp "$WORK/icon.png" "$WORK/res/drawable/ic_launcher_foreground.png"

cat > "$WORK/res/values/strings.xml" <<'XML'
<resources>
    <string name="app_name">Fixture App</string>
</resources>
XML
cat > "$WORK/res/values/colors.xml" <<'XML'
<resources>
    <color name="ic_launcher_background">#336699</color>
</resources>
XML
cat > "$WORK/res/mipmap-anydpi-v26/ic_launcher.xml" <<'XML'
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
XML
cat > "$WORK/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.example.fixture"
    android:versionCode="7"
    android:versionName="1.2.3">
    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
    <application
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher" />
</manifest>
XML

"$AAPT2" compile --dir "$WORK/res" -o "$WORK/compiled.zip"
"$AAPT2" link -o "$WORK/base.apk" -I "$ANDROID_JAR" \
  --manifest "$WORK/AndroidManifest.xml" "$WORK/compiled.zip" \
  --min-sdk-version 24 --target-sdk-version 36

cp "$WORK/base.apk" "$OUT/unsigned.apk"

sign() {
  local input="$1" output="$2"; shift 2
  "$APKSIGNER" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
    --ks-key-alias fixture "$@" --out "$output" "$input"
}

sign "$WORK/base.apk" "$OUT/signed-v2.apk" \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled false
sign "$WORK/base.apk" "$OUT/signed-v3.apk" \
  --v1-signing-enabled false --v2-signing-enabled false --v3-signing-enabled true
sign "$WORK/base.apk" "$OUT/adaptive-icon.apk" \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled false

"$APKSIGNER" sign --ks "$EXPIRED_KS" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias expired --v1-signing-enabled false --v2-signing-enabled true \
  --v3-signing-enabled false --v4-signing-enabled false \
  --out "$OUT/expired.apk" "$WORK/base.apk"

cp "$OUT/signed-v2.apk" "$OUT/tampered.apk"
printf 'not part of the signed archive\n' > "$WORK/payload.txt"
(cd "$WORK" && zip -q "$OUT/tampered.apk" payload.txt)

head -c 4096 "$OUT/signed-v2.apk" > "$OUT/corrupted.apk"

ls -lh "$OUT"
