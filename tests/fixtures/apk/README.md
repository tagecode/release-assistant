# APK fixtures

These APKs are generated from scratch by `scripts/make-fixtures.sh`; they contain no third-party
app content. The signing keys are throwaway PKCS#12 keys created in a temp directory
(`CN=Fixture, O=Release Assistant, C=US`, plus `CN=Expired Fixture` with a 2020 expiry)
and are not committed.

| File | Purpose | Signature |
|---|---|---|
| `signed-v2.apk` | v2 verification, manifest/resources | v2 only |
| `signed-v3.apk` | v3 verification | v3 only |
| `adaptive-icon.apk` | adaptive icon XML foreground | v2 only |
| `expired.apk` | expired certificate detection (signature remains valid) | v2 only, cert expired 2020 |
| `unsigned.apk` | unsigned rejection | none |
| `tampered.apk` | added ZIP entry after signing | invalidated v2 |
| `corrupted.apk` | truncated ZIP | malformed |

All fixtures share:

- package `com.example.fixture`
- versionName `1.2.3`, versionCode `7`
- minSdk `24`, targetSdk `36`, compileSdk `36`
- label `Fixture App`
- permissions `CAMERA`, `INTERNET`, `SYSTEM_ALERT_WINDOW`

Regenerate and check with Android build-tools:

```bash
./scripts/make-fixtures.sh
./scripts/verify-fixtures.sh
```

The Rust fixture tests in `src-tauri/src/apk/mod.rs` assert the same fields and signature
outcomes. CI's `oracle` job runs `verify-fixtures.sh` against `aapt2` / `apksigner`.
