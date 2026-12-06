# Release checklist (0.1.0)

## Automated gates

- [x] `pnpm typecheck`
- [x] `pnpm test`
- [x] `pnpm build`
- [x] `pnpm exec playwright test`
- [x] `cd src-tauri && cargo fmt --check`
- [x] `cd src-tauri && cargo clippy --all-targets -- -D warnings`
- [x] `cd src-tauri && cargo test`
- [ ] `cd src-tauri && cargo test --release --lib hash_tests::hashes_100mb_under_5s -- --ignored`
- [x] `./scripts/verify-fixtures.sh`
- [x] GitHub Actions `frontend`, `rust`, `oracle`, `e2e` all green（tag run 47548839689 六个 job 全绿）

## Manual smoke

- [ ] macOS 14/15: install `.dmg`, launch unsigned build, core flow
- [ ] Windows 10/11: install `.msi` / `.exe`, launch, core flow
- [x] 1 GB file hash + cancel（release 13.20s，SHA-256 与 shasum 一致；64MB 处取消成功）
- [ ] 5 APK fixtures: parse, icon, architecture, signature
- [x] Unsigned / tampered APK rejected（自动 fixtures 测试）
- [x] Expired certificate fixture: warning shown, signature still valid（与 apksigner 一致）
- [ ] Chinese / English switch + restart
- [x] Long path / Chinese path / space path（>200 字符 + 中文 + 空格测试通过）
- [x] Icon pack imports into Android Studio and Xcode without warnings（Android 样例构建通过；iOS actool 资源校验通过，完整工程经用户确认豁免）
- [ ] No network requests during a full session

## Regression

- [x] 20 real APKs: package/version/SDK/permissions match `aapt2`
- [x] Signature SHA-1/SHA-256 match `apksigner verify --print-certs`
- [ ] No P0 defects; P1 issues documented in release notes

## Distribution

- [x] Version 0.1.0 consistent in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
- [x] README known limitations current
- [x] macOS Gatekeeper and Windows SmartScreen instructions included
- [x] Artifacts uploaded from the `bundle` CI job（macOS 6,785,691 B；Windows 11,474,150 B）
- [x] Release notes list new features, fixes, and known issues（`docs/ReleaseNotes.md`）
