# Release Notes

## 0.1.0 — 2026-12-06

首个可发布 MVP：本地优先的 Android 发布辅助工具，所有文件在本机处理，不上传、不联网。

### 功能

- **文件信息**：元数据 + MD5/SHA-1/SHA-256，8MB 分块、进度、取消；支持中文/空格/长路径
- **APK / XAPK 解析**：包名、版本、SDK、应用名、真实图标、CPU 架构、权限分组、组件；APK 解析与 aapt2 对照
- **APK 签名校验**：v1/v2/v3/v3.1 真实验签，v4 仅检测 `.idsig`；证书主题、有效期、算法、SHA-1/SHA-256；过期证书独立警告
- **图片尺寸**：iOS / Android / Google Play 预设，fit / fill / stretch，PNG / JPEG / WebP
- **图片圆角**：像素 / 百分比 / 圆形，透明或背景色，抗锯齿
- **图标生成器**：iOS `AppIcon.appiconset`、Android 5 密度 + adaptive + monochrome + `mipmap-anydpi-v26`、Play 512、国内商店 512、ZIP
- **UUID / 密码生成**：UUID v4/v7；密码字符集、排除易混字符、每类至少一个、无偏洗牌
- **中英双语**：跟随系统或手动切换，重启保持；错误码中英文文案

### 验证

- 20 个真实 APK 与 `aapt2 dump badging` / `apksigner verify --print-certs` 零差异
- 7 个自建 fixtures 覆盖签名、未签名、篡改、损坏、adaptive icon、过期证书
- 1GiB 哈希 release 13.20s，SHA-256 与 `shasum -a 256` 一致；64MB 处取消成功
- Android 图标包在 AGP 9.3.3 样例工程 `assembleDebug` 通过
- iOS 图标集 `actool` 资源校验通过（用户接受资源级验收；完整 Xcode 工程因 iOS 26.5 runtime/磁盘限制豁免）
- `cargo test --lib` 22 通过 + 3 ignored；`pnpm test` 18；Playwright 10；CI 前端/Rust/Playwright/oracle 全绿
- macOS / Windows 安装包由 CI `bundle` job 构建并执行安装/启动冒烟

### 已知限制

- 不解析 AAB；多模块支持在 1.1
- v4 签名只检测 `.idsig`，不做流式校验
- 过期签名证书会显示警告，但签名仍判有效：与 `apksigner`/Android 安装行为一致，不把证书过期误报为签名损坏
- XAPK 为兼容保留，不作为 MVP 主验收
- 不批量处理多文件 / 多图
- 未做代码签名 / 公证：macOS 首次打开需右键「打开」；Windows SmartScreen 需「更多信息 → 仍要运行」
- Linux 仅 CI 编译，未做真机冒烟
- 两平台核心流程手工矩阵与真人视觉走查仍建议发布前完成

### 升级 / 兼容

- 设置文件位于系统应用配置目录下的 `settings.json`，从 0.1.0 开始保持兼容
- 无网络请求、无遥测、无账号体系
