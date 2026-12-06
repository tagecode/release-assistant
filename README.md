# Release Assistant

本地优先的 Android 发布辅助工具：解析 APK、校验签名、检查哈希、调整图片、生成应用图标，以及批量生成 UUID / 密码。所有文件都在本机处理，不上传、不联网。

## 功能

- **文件信息**：文件元数据 + MD5 / SHA-1 / SHA-256，分块计算、进度与取消
- **包解析**：APK / XAPK 包名、版本、SDK、应用名、真实图标、CPU 架构、权限分组、组件
- **APK 签名校验**：v1 / v2 / v3 / v3.1 真实验签，v4 仅检测 `.idsig`；证书主题、有效期、算法、SHA-1/SHA-256
- **图片尺寸**：iOS / Android / Google Play 预设、自定义尺寸、fit / fill / stretch、PNG / JPEG / WebP
- **图片圆角**：像素 / 百分比 / 圆形、透明或背景色、抗锯齿
- **图标生成器**：iOS `AppIcon.appiconset`、Android 5 密度 + adaptive + monochrome + `mipmap-anydpi-v26`、Play 512、国内商店 512、ZIP 导出
- **UUID 生成器**：v4 / v7，批量、大小写、连字符
- **密码生成器**：长度 / 字符集 / 排除易混字符、每类至少一个、无偏洗牌、熵值强度
- **中英双语**：跟随系统或手动切换，重启保持

## 快速开始

前置要求：

- Node.js 22+、pnpm 10+
- Rust 1.99.1（仓库内 `rust-toolchain.toml` 已固定）
- Tauri 2 平台依赖（macOS 需要 Xcode Command Line Tools；Windows 需要 WebView2）

```bash
pnpm install
pnpm tauri dev
```

只跑前端：

```bash
pnpm dev
```

## 测试

```bash
pnpm typecheck
pnpm test
pnpm build

cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

端到端测试使用 Playwright，`mockIPC` 覆盖文件信息与包解析路径：

```bash
pnpm exec playwright install chromium
pnpm exec playwright test
```

100MB 哈希性能基准（release，约 1 秒）：

```bash
cd src-tauri
cargo test --release --lib hash_tests::hashes_100mb_under_5s -- --ignored --nocapture
```

## Fixtures 与官方工具对照

`tests/fixtures/apk/` 内是脚本生成的自建 APK，不包含第三方内容，可直接入库。重新生成需要 Android SDK build-tools 与 JDK：

```bash
./scripts/make-fixtures.sh
./scripts/verify-fixtures.sh
```

`make-fixtures.sh` 使用 `aapt2` 打包、`apksigner` 生成 v2/v3、未签名、篡改、截断、adaptive-icon 和过期证书样例；`verify-fixtures.sh` 用 `aapt2 dump badging` 与 `apksigner verify` 核对。CI 的 `oracle` job 会安装 build-tools 并执行同一脚本。

## 真实 APK 回归

本机准备 20 个 APK（建议 18 个 F-Droid 包 + 2 个国内应用包），然后运行：

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
./scripts/regression-apks.py /path/to/apk-dir --min-samples 20
```

脚本会构建 `inspect_apk` example，并逐包对比 `aapt2 dump badging` 与 `apksigner verify --print-certs` 的包名、版本、SDK、应用名、权限、架构、签名方案和证书指纹。2026-12-06 的样本结果为 20/20 零差异；样本因体积和许可证不提交。

## 打包

```bash
pnpm tauri build
```

产物：

- macOS：`src-tauri/target/release/bundle/dmg/*.dmg`
- Windows：`src-tauri/target/release/bundle/msi/*.msi`、`nsis/*.exe`

当前版本 `0.1.0`，未做代码签名 / 公证（发布说明见 [docs/ReleaseNotes.md](docs/ReleaseNotes.md)）：

- macOS 首次打开需右键「打开」，或在「系统设置 → 隐私与安全性」中允许
- Windows SmartScreen 会提示未知发布者，需「更多信息 → 仍要运行」

CI 的 `bundle` job 只在 `workflow_dispatch` 或 `v*` tag 时构建 macOS / Windows 未签名产物，并执行安装/启动冒烟（macOS 挂载 DMG 启动 8 秒；Windows 静默安装后启动 10 秒）。

## 已知限制

- 不解析 AAB；AAB 多模块支持在 1.1 范围
- v4 签名只检测 `.idsig` 存在，不做流式校验
- 过期签名证书会显示警告，但签名仍判有效：与 `apksigner`/Android 安装行为一致
- XAPK 为兼容保留路径，不作为 MVP 主验收
- 不批量处理多文件 / 多图；1.1 再扩展
- 后端技术错误详情仍为中文，仅用于诊断；界面按错误码显示中英文文案
- Linux 仅 CI 编译，未做真机冒烟
- Android 图标包已在最小样例工程通过 `assembleDebug`；iOS 图标集通过 `actool` 资源校验（资源级验收，完整 Xcode 工程因 iOS 26.5 runtime/磁盘限制豁免）
- 两平台核心流程手工矩阵仍待发布前完成

## 目录

```text
src/                 React 前端
src/locales/         中英文资源
src-tauri/src/apk/   APK 容器、清单、资源表、签名
src-tauri/src/images.rs  图片与图标引擎
tests/               Playwright 与 APK fixtures
scripts/             fixtures 生成 / 校验脚本
docs/                PRD、架构、MVP 计划
```

## 技术栈

React 18 + TypeScript + Vite + Tailwind + shadcn/ui；Rust + Tauri 2；`rusty-axml` / `resand` / `apksig-rs` / `x509-cert` / `image` / `zip`。
