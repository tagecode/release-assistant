# Release checklist (0.1.0)

## Automated gates

- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] `pnpm exec playwright test`
- [ ] `cd src-tauri && cargo fmt --check`
- [ ] `cd src-tauri && cargo clippy --all-targets -- -D warnings`
- [ ] `cd src-tauri && cargo test`
- [ ] `cd src-tauri && cargo test --release --lib hash_tests::hashes_100mb_under_5s -- --ignored`
- [ ] `./scripts/verify-fixtures.sh`
- [ ] GitHub Actions `frontend`, `rust`, `oracle`, `e2e` all green

## Manual smoke

- [ ] macOS 14/15: install `.dmg`, launch unsigned build, core flow
- [ ] Windows 10/11: install `.msi` / `.exe`, launch, core flow
- [x] 1 GB file hash + cancel（release 13.20s，SHA-256 与 shasum 一致；64MB 处取消成功）
- [ ] 5 APK fixtures: parse, icon, architecture, signature
- [ ] Unsigned / tampered APK rejected
- [ ] Chinese / English switch + restart
- [x] Long path / Chinese path / space path（>200 字符 + 中文 + 空格测试通过）
- [x] Icon pack imports into Android Studio and Xcode without warnings（Android 样例构建通过；iOS actool 资源校验通过，完整工程经用户确认豁免）
- [ ] No network requests during a full session

## Regression

- [ ] 20 real APKs: package/version/SDK/permissions match `aapt2`
- [ ] Signature SHA-1/SHA-256 match `apksigner verify --print-certs`
- [ ] No P0 defects; P1 issues documented in release notes

## Distribution

- [ ] Version bumped in `package.json` and `src-tauri/tauri.conf.json`
- [ ] README known limitations current
- [ ] macOS Gatekeeper and Windows SmartScreen instructions included
- [ ] Artifacts uploaded from the `bundle` CI job
- [ ] Release notes list new features, fixes, and known issues
