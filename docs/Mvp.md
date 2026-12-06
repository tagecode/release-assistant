# Release Assistant MVP 开发计划

| 项目 | 内容 |
|---|---|
| 文档版本 | v0.2 |
| 日期 | 2026-12-05 |
| 依据 | `docs/Prd.md` v0.4、`docs/Arch.md`、`docs/Idea.md`、`docs/PrepareForApp.md`、当前仓库实现 |
| 状态 | 已确认：D1A / D2 不进 / D3 macOS+Windows / D4 删除 |
| MVP 目标 | 7 周内交付可自用、可分发的 Android 发布体检与素材生成桌面工具 |

## 0. 一页结论

- **MVP 不是把 PRD M1 全部做完**。PRD M1 的 9 项能力中，APK 解析、签名校验、图标生成、国际化都需要重写或从零建设；按当前单人节奏，完整 M1 约 8 周。
- **建议的 MVP 基线为 7 周 / 约 32.5 人日**（功能实现 27 人日 + 测试/联调/打包/缓冲 5.5 人日）：APK（不含 AAB）+ v2/v3 真实验签 + 中英双语 + iOS/Android 图标包 + 现有工具补齐。AAB、v1/v4 验签、批量图片处理放到 1.1。
- 截至 W7-06，**开发完成度约 95%，发布验收完成度约 98%**：W1–W6 代码与自动化已完成，20 个真实 APK 回归 20/20 通过，macOS/Windows 安装包均已在 CI 完成安装/启动冒烟；Android 图标包样例工程构建通过，iOS 图标集 actool 资源校验通过（用户 2026-12-06 接受资源级验收，完整 Xcode 工程因 iOS 26.5 runtime/磁盘空间不再作为 Gate）；1GB 哈希、取消与中文/空格/长路径通过。发布 Gate 仅剩两平台核心流程手工矩阵与发布前真人视觉走查。
- **4 个决策已于 2026-12-05 确认**：D1A（7 周可发布版）、D2 不进 AAB、D3 macOS+Windows、D4 删除登录/注册/模板页。

## 1. MVP 定义

### 1.1 目标用户与场景

目标用户：独立开发者 / 小团队，在 macOS 或 Windows 上发布 Android 应用，需要在一个本地工具里完成：

1. 选一个 APK，确认包名、版本、SDK、架构、权限、应用名、图标是否正确。
2. 确认 APK 的签名是否真实有效、证书是否过期、指纹是否匹配。
3. 生成商店和工程可直接使用的图标、尺寸图、圆角图。
4. 复制哈希、UUID、密码等发布过程需要的信息。
5. 全程离线，不上传安装包，不登录账号。

### 1.2 MVP 成功标准

- 新用户首次打开后 **3 分钟内**完成一次“选 APK → 看体检结果 → 复制 SHA-256”。
- 对 20 个真实 APK（18 个 F-Droid 开源包 + 2 个国内应用包）与 6 个自建 fixtures（含损坏/未签名/篡改）的解析结果与 `aapt2` / `apksigner` 一致。
- 签名结论**零假阳性**：未验证通过时绝不显示“已验证”。
- 生成的 iOS/Android 图标包可直接放入工程，尺寸、目录、`Contents.json`、自适应图标 XML 正确。
- 中文/英文切换即时生效，重启后保持；断网功能完整。
- macOS 与 Windows 安装包可启动，CI 全绿。

### 1.3 MVP 不做（Out of Scope）

- AAB 解析（⚠️ 待决策；如需要，+4 人日）。
- APK v4 `.idsig` 的真实流式验证（只显示“未验证/未支持”，不伪造结论）。
- iOS IPA、截图处理、提审信息管理、一键体检、敏感词检查、CI 命令行、自动更新、云同步。
- 批量图片处理、批量文件哈希（1.1 再做；MVP 只做单文件，但保留进度与取消）。
- 代码签名、公证、商店自动上传。
- 账号、登录、注册、用户管理、仪表盘。

## 2. 启动时实现基线（W1 前事实，供对照）

| 模块 | 已有 | 主要缺口 | 结论 |
|---|---|---|---|
| 应用外壳 | Tauri 2 + React 18 + Vite 6 + shadcn/ui；路由与侧边栏可运行 | 首页、设置、仪表盘、用户页是模板占位；登录/注册是 mock 且拦截 APK 签名页 | 需清理 |
| 国际化 | 无 i18n 依赖；全部文案硬编码中文 | 无语言切换、无资源文件、无持久化 | 从零建设 |
| 文件信息 | `src/pages/package-info.tsx` 单文件；`get_file_info`（`src-tauri/src/lib.rs:34`）分块算 MD5/SHA-1/SHA-256 | 无进度、无取消、无批量；哈希在异步命令内同步计算 | 可复用，需改造 |
| APK 解析 | `src/pages/package-parse.tsx`；`parse_android_package`（`src-tauri/src/lib.rs:139`）用 `rusty-axml` 读清单；XAPK 走 `parse_xapk_file`（`src-tauri/src/lib.rs:316`） | `PackageInfo`（`src-tauri/src/lib.rs:121-136`）无应用名、架构、权限分组；图标靠文件名猜（`src-tauri/src/lib.rs:424`）；无 AAB；无资源表 | 浅层实现，需重写核心 |
| 签名校验 | `src/pages/apk-signature.tsx` 有 v1–v4 UI；`verify_apk_signature`（`src-tauri/src/lib.rs:1233`）存在 | 后端是启发式：v1 证书恒为 `None`（`:1318`）；v2 只要存在 `AndroidManifest.xml` 就判 present（`:1327-1332`）；v3=v2、v4=v3；不做密码学验证 | **不可用于发布判断** |
| UUID | `generate_uuids`（`src-tauri/src/lib.rs:1057`）；UI 支持 v4/v7 | v7 分支直接调用 `Uuid::new_v4()`（`:1068-1072`），是假 v7；无 v1 | 需修正或移除 v7 |
| 密码 | `generate_passwords`（`src-tauri/src/lib.rs:1105`）；字符集、长度、排除易混字符 | 洗牌算法有偏且可能重复取同一字符（`:1189-1194`）；没有严格保证每类字符至少一个；强度只在 UI 粗算 | 需重写核心 |
| 图片尺寸 | `src/pages/image-process.tsx`；`resize_image`（`:657`）支持 fit/fill/stretch、PNG/JPEG/WebP | 单图；无商店预设、无批量、无自定义命名；输入走 base64 | 可复用，需补预设 |
| 图片圆角 | `src/pages/image-radius.tsx`；`add_image_radius`（`:776`） | 单图；无圆形、无背景色、无批量 | 需补能力 |
| 图标生成 | `src/pages/icon-generator.tsx`；`generate_app_icons`（`:935`）按像素尺寸缩放+圆角 | 只是通用 PNG 尺寸；无 iOS `AppIcon.appiconset`、无 Android mipmap/自适应图标/512 商店图、无目录打包 | 需重做 |
| 测试/CI | Playwright 脚手架 + `tests/example.spec.ts`（测的是 playwright.dev）；`.github/workflows/playwright.yml` 不构建应用 | 没有 Rust 测试、没有前端单测、没有 Tauri 打包 CI、没有 fixtures | 从零补 |

补充事实：

- `src-tauri/src/lib.rs` 1471 行，所有命令集中在一个文件；`src-tauri/Cargo.toml` 没有 `resand`、`apksig-rs`、`prost`、`aho-corasick`。
- `src/App.tsx` 的 `/apk-signature`、`/dashboard`、`/users`、`/settings` 被 `AuthContext` 拦截；`AuthContext` 使用内存 `Store`，重启即丢失，属于模板遗留。
- `docs/Mvp.md` 原为空文件，本文件为首次写入。

## 3. MVP 功能清单

优先级均为 P0；“MVP 范围”是本次交付边界，“1.1”是明确延后项。

| ID | 对应 PRD | 功能 | MVP 范围 | 当前状态 | 人日 | 验收摘要 |
|---|---|---|---|---|---|---|
| M0-01 | — | 工程清理与信息架构 | 删除登录/注册/仪表盘/用户管理/mock auth；导航收敛为「体检 / 生成 / 图片 / 设置」；首页改为真实工作台 | 应用壳已完成 | 1 | `grep` 无 `useAuth`/`login` 路由；应用启动直达首页 |
| M0-02 | FR-20 前置 | 设置与持久化 | 语言、默认输出目录、主题（跟随系统/亮/暗）；本地 JSON 持久化；统一 Toast/错误码 | 100% | 1 | 重启后设置保持；错误有可读文案 |
| M0-03 | FR-20 | 中英双语 | i18next + react-i18next；`zh-CN`/`en-US` 资源；系统语言默认、英文回退；设置内即时切换 | 已完成 | 4 | 切换即时生效；重启保持；无硬编码中文 |
| M1-01 | FR-01 | 文件信息与哈希 | 单文件；名称/路径/大小/类型/修改时间；MD5/SHA-1/SHA-256；进度、取消、复制 | 100% | 1.5 | 1GB 文件不卡 UI；哈希与 `shasum` 一致；取消生效 |
| M1-02 | FR-02 | APK 解析 | APK only；包名/版本/应用名/min-target-compileSdk/架构/权限分组/图标；JSON 导出；错误码 | 95%；6 个 fixtures + 20 个真实 APK 与 aapt2/apksigner 回归均为 0 差异 | 5 | 6 个 fixtures 与 `aapt2` 一致；无资源表猜测 |
| M1-03 | FR-03 | 签名校验 | v1/v2/v3/v3.1 真实验签；证书 subject/issuer/有效期/算法/SHA-1/SHA-256；未签名/篡改明确报错；过期证书明确提示（签名仍有效，与 apksigner/Android 一致）；v4 仅检测 `.idsig` | 90% | 4 | 与 `apksigner verify --print-certs` 一致；零假阳性 |
| M2-01 | FR-04 | UUID 生成 | v4 必须；v7 用真实时间戳实现（或从 UI 移除）；批量、大小写、连字符 | 100% | 0.5 | 版本位正确；v7 单调可排序；10k 无重复 |
| M2-02 | FR-05 | 密码生成 | 长度/字符集/排除易混；严格保证每类至少一个；无偏洗牌；强度展示；批量复制 | 100% | 1 | 长度精确；字符集合规；10k 抽样分布合理 |
| M3-01 | FR-06 | 图片尺寸 | 单图；iOS/Android/商店预设；自定义；fit/fill/stretch；PNG/JPEG/WebP；质量；输出到文件 | 95% | 1.5 | 输出尺寸精确；三种模式正确；JPEG 质量生效 |
| M3-02 | FR-07 | 图片圆角 | 单图；像素/百分比圆角；圆形；透明或指定背景色；抗锯齿；PNG alpha 保留 | 95% | 1 | 四角平滑；圆形无锯齿；JPEG 背景正确 |
| M3-03 | FR-08 | 图标生成器 | iOS 1024（无 alpha）+ `AppIcon.appiconset`；Android legacy mipmap + adaptive（foreground/background/monochrome）+ 512 商店图；目录/ZIP 导出 | 95% | 3.5 | 解压后目录/尺寸/XML/`Contents.json` 正确；Android 样例构建通过，iOS actool 资源校验通过 |
| M4-01 | 非功能 | 测试、CI、打包 | Rust 单测/集成 fixtures；Vitest 组件测试；Playwright mockIPC E2E；macOS+Windows 打包；CI 矩阵 | 90%；CI/测试/macOS+Windows 安装冒烟完成，手工矩阵待补 | 3 | CI 全绿；两平台安装包可启动；性能达标 |

功能实现合计约 **27 人日**；加上测试、联调、打包与缓冲约 5.5 人日，总计约 **32.5 人日**。按单人 5 天/周约 **6.5 周**，排期 **7 周**（含 2.5 天缓冲）。

### 3.1 明确延后到 1.1

- AAB 解析（`BundleConfig.pb` + base module manifest/resources）。
- v1 JAR 验签、v4 `.idsig` 验签。
- 批量文件哈希、批量图片处理、批量图标导出。
- iOS IPA 解析、截图处理、提审信息、敏感词、一键体检、CI CLI。
- Linux 发行版实机验收（CI 只做编译检查）。
- 自动更新、签名/公证、商店上传。

## 4. 决策记录（已确认）

| 编号 | 决策 | 确认结果 | 备选与影响 |
|---|---|---|---|
| D1 | MVP 范围与周期 | **A. 7 周可发布版**：本文第 3 节，APK only、v1/v2/v3/v3.1、双语、mac+win | B. 严格 PRD M1：+AAB +三平台，约 9 周；C. 3 周演示版：只清理现有页面 + APK 只读解析 + 签名标“未验证”，不可对外承诺 |
| D2 | AAB 是否进 MVP | **不进**，1.1 做 | 进：+4 人日（protobuf 清单 + base resources + 测试），且需要额外的 AAB fixtures |
| D3 | 首批发布平台 | **macOS + Windows**；Linux 只跑 CI | 三平台：+1 人日打包/验证；Linux 需额外 WebKitGTK 兼容测试 |
| D4 | 登录/注册/模板页 | **全部删除** | 保留：需补真实账号/后端，和“本地优先、无账号”的 PRD 冲突，不建议 |

确认时间：2026-12-05。若后续变更 D1/D2，第 5 节需要追加对应任务并顺延周期。

> 批量图片、Linux 实机验收已按“延后”处理；如果这些是硬需求，也属于范围变更，需要一并确认。

## 5. 开发计划（按周，可执行）

### 第 1 周：工程基线、设置、i18n 骨架、测试骨架

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W1-01 | 删除 `src/pages/login.tsx`、`register.tsx`、`dashboard.tsx`、`users.tsx`、`src/services/mock-auth.ts`、`src/contexts/AuthContext.tsx`；清理 `App.tsx` 的 `AuthProvider`/`protectedRoutes`；侧边栏去掉用户区 | 干净的应用壳 | `grep -R "useAuth\|mock-auth\|/login" src` 无结果；`pnpm build` 通过 | 1 |
| W1-02 | 新导航：体检（文件信息/包解析/签名）、生成（UUID/密码）、图片（尺寸/圆角/图标）、设置；首页改为工作台（最近文件占位、快捷入口） | 信息架构 v1 | 手工点遍 4 组路由；无空白页 | 0.5 |
| W1-03 | 设置持久化：语言、输出目录、主题；用 Tauri `app_config_dir` 下 JSON（或 `tauri-plugin-store`）；统一 `AppError { code, message, detail }` 与 Toast | 设置页 + 错误组件 | 重启后设置保持；错误码可读 | 1 |
| W1-04 | 引入 `i18next`/`react-i18next`；`src/locales/{zh-CN,en-US}/{common,app}.json`；语言检测（系统 → en 回退）；`Setting` 切语言即时生效 | i18n 骨架 | 切换语言，导航/首页/设置即时变化；刷新保持 | 2 |
| W1-05 | 测试骨架：Vitest + Testing Library；Playwright `webServer` + `mockIPC`；Rust `cargo test` 空跑；CI 草案 | 测试与 CI 骨架 | `pnpm test`、`cargo test`、`pnpm exec playwright test` 可跑 | 1 |

**W1 实施记录（2026-12-05）**：W1-01/02/04/05 已完成；W1-03 已完成语言/主题/输出目录的 Tauri JSON 持久化，`AppError`/Toast 统一顺延到 W2 与错误码任务一起做。验证结果：`pnpm typecheck`、`pnpm test`（12 个单测）、`pnpm build`、`cargo fmt --check`、`cargo test`、`pnpm exec playwright test`（3 个 E2E）均通过；`cargo clippy --all-targets` 仅剩既有风格警告（未用 `-D warnings`）。

**周 Gate**：`pnpm typecheck && pnpm build && cd src-tauri && cargo check`；应用启动无登录拦截；中英切换可用。

### 第 2 周：文件信息 + APK 解析核心

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W2-01 | 重构 `get_file_info`：`spawn_blocking` + 分块哈希 + `hash-progress` 事件 + 取消令牌；前端进度条/取消 | FR-01 完成 | 1GB 文件期间 UI 可操作；取消后停止；SHA-256 与 `shasum -a 256` 一致 | 1.5 |
| W2-02 | 拆分 `src-tauri/src/apk/{mod,container,manifest}.rs`；保留命令签名；统一错误码；ZIP 安全检查（条目数/大小/压缩比/路径穿越） | 可测试的解析骨架 | `cargo test`；恶意 ZIP fixture 被拒绝 | 2 |
| W2-03 | 解析 manifest：包名、versionName/Code、uses-sdk、application label/icon 引用、权限；权限按 normal/dangerous/special 分组（内置映射表） | manifest 结果 | 与 `aapt2 dump badging` 对比 5 个 fixtures | 1.5 |

**周 Gate**：对 `fixtures/apk/*.apk` 输出稳定 JSON；包名/版本/SDK/权限与 `aapt2` 一致；应用名和图标仍可暂用 fallback，但不得伪造。

**W2 实施记录（2026-12-05）**：W2-01/02/03 代码完成。`get_file_info` 改为 `spawn_blocking` + 8MB 分块 + `hash-progress` 事件 + `cancel_hash`；新增 `src-tauri/src/apk/{mod,container,manifest}.rs`，容器层限制条目数/单条大小/总量/压缩比并拒绝路径穿越，manifest 层输出包名、版本、SDK、label/icon 引用与权限分组；`PackageInfo` 新增 `app_name`、`app_icon_ref`、`permission_groups`，AAB/APKS 明确返回不支持；前端文件信息页接入进度/取消/修改时间，包解析页展示应用名与分组权限并移除 AAB 入口。验证：`pnpm typecheck`、`pnpm test`（12）、`pnpm build`、`cargo fmt --check`、`cargo test --lib`（8）、`pnpm exec playwright test`（4）通过。另用两个本机 APK 做了冒烟：包名/版本/SDK/权限可解析，`application@label` 正确识别为未解析资源引用而非伪造明文。**官方工具验收（2026-12-05）**：使用 Android SDK Build-Tools 36.0.0 的 `aapt2 2.20` 与 `apksigner 0.9`，对本机两个真实 APK 做对比：`com.heytap.market` 的 package/version/minSdk/targetSdk/compileSdk 与 96 个权限（去重后）全部一致；`com.tagecode.biushow` 的对应字段与 9 个权限全部一致。`application@label` 仍是资源引用（本阶段不伪造），真实解析在 W3；两包分别覆盖 v1/v2/v3 与 v2-only，可作为 W3 签名样本。5 个 fixtures 的 CI matrix 仍在 W6。

### 第 3 周：应用名/图标/架构 + 签名校验

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W3-01 | 接 `resand`（或 `abxml`）解析 `resources.arsc`；解析 `application@label` 默认配置字符串；解析 `application@icon` 的 density 路径；adaptive icon XML 取 foreground/background | 应用名 + 真实图标 | 5 个 fixtures 的应用名/图标与 `aapt2`/系统显示一致；无资源时回退包名并提示 | 2 |
| W3-02 | 架构识别：扫描 `lib/<abi>/*.so`，映射 arm64-v8a/armeabi-v7a/x86/x86_64，输出 32/64 位摘要 | 架构字段 | 含/不含 native 库的 fixtures 结果正确 | 0.5 |
| W3-03 | 接 `apksig-rs`（先 1 天 spike）：解析 APK Signing Block，验证 v1/v2/v3/v3.1；取证书 subject/issuer/有效期/算法/SHA-1/SHA-256；v4 只检测 `.idsig` | 真实签名结果 | 与 `apksigner verify --print-certs` 对比；未签名/篡改拒绝；过期证书标记警告 | 2.5 |
| W3-04 | 更新 `ApkSignatureResult`：`verified`、`scheme`、`certificates[]`、`warnings/errors`；前端展示指纹、有效期、debug/release 提示；删除“已签名/签名无效”的模糊文案 | 签名页 | UI 不再把 present 当 verified；错误可定位 | 1 |

**周 Gate**：签名结论零假阳性；v1/v2/v3/v3.1 通过与 `apksigner` 一致；应用名/图标不再靠文件名猜测。

**W3 实施记录（2026-12-05）**：W3-01/02/03/04 代码完成。`resources.rs` 用 resand 解析 `resources.arsc`，按默认 locale/最高密度解析 label/icon；adaptive icon 用 resand XMLTree 读取 `foreground`，真实 APK `res/BW.xml` 解析到 `res/5c.webp`；`manifest.rs` 保留资源 ID，不再把 ID 当文本。`signature.rs` 用 apksig-rs 完成 v1/v2/v3/v3.1 验签与证书解析，v4 仅检测 `.idsig`；UI 区分 present/verified，展示 SHA-1/SHA-256、有效期、算法、debug 证书。架构扫描 `lib/<abi>`。本机双 APK 验收：`com.heytap.market` label `App Market`、icon `r/au/ic_launcher_nearme_market.png`、arch `arm64-v8a`、v1/v2/v3 verified；`com.tagecode.biushow` label `BiuShow`、adaptive foreground `res/5c.webp`、arch `arm64-v8a/armeabi-v7a/x86/x86_64`、v2 verified；证书 SHA-1/SHA-256 与 `apksigner --print-certs` 完全一致。验证：`cargo test --lib` 9、`pnpm typecheck`、`pnpm test` 12、`pnpm build`、Playwright 5 通过；`cargo clippy` 仅既有警告。**Gate 缺口**：未签名/篡改/证书过期 fixtures 与 5-fixture 矩阵仍在 W6；其中过期证书 fixture 已于 2026-12-06 补齐。

### 第 4 周：图片尺寸、圆角、图标生成器

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W4-01 | 图片尺寸：店铺预设（iOS 6.7/6.5、Android 1080×1920、Play 1024×500、512 图标）、自定义、三模式、格式/质量、输出目录/文件名 | FR-06 单图版 | 输出尺寸逐像素正确；三种模式目视+像素检查；JPEG 质量变化 | 1.5 |
| W4-02 | 圆角：像素/百分比、圆形、背景色、抗锯齿；PNG 透明、JPEG 铺底；输出目录 | FR-07 单图版 | 四角 alpha 正确；圆形边缘平滑；JPEG 无黑边 | 1 |
| W4-03 | 图标引擎：源图 1024；iOS 无 alpha 1024 + 全尺寸 `AppIcon.appiconset`/`Contents.json`；Android legacy 5 密度 + round；adaptive 108dp/72dp 安全区 + `mipmap-anydpi-v26` XML + monochrome；Play 512；ZIP/目录导出 | FR-08 | 解压后目录树、尺寸、XML、JSON 全部正确；Xcode/Android Studio 可直接导入 | 3.5 |

**周 Gate**：生成的图标包在样例 Android/iOS 工程中无警告导入；图片输出尺寸与命名可复现。

**W4 实施记录（2026-12-05）**：W4-01/02/03 代码完成。新增 `src-tauri/src/images.rs` 统一图片引擎：`resize` 支持 fit/fill/stretch、PNG/JPEG/WebP 与 JPEG 质量；`radius` 支持像素/百分比/圆形、透明或指定背景色、16 采样抗锯齿；`generate_icon_pack` 生成 iOS 18 项 `AppIcon.appiconset/Contents.json`（iPhone/iPad/ios-marketing，1024 去 alpha）、Android 5 密度 legacy + round + 108dp adaptive foreground/monochrome + `mipmap-anydpi-v26` XML + `values` 背景色、Google Play 512、国内商店 512 方形/圆角，并输出 `icon-pack.zip`。`lib.rs` 将旧 `generate_app_icons` 替换为 `generate_icon_pack`，`resize_image`/`add_image_radius` 委托新引擎。前端：图片尺寸页加入 iOS 6.7/6.5、Android 1080×1920、Play 1024×500/512 预设，质量仅对 JPEG 生效；圆角页重写为像素/百分比/圆形 + 背景色 + 透明度 + PNG/JPG/WebP；图标页重写为平台选择 + 输出目录 + 背景色 + 结果预览 + ZIP/目录打开。验证：`cargo test --lib` 12 通过、1 个慢速图标包测试 ignored（手动执行通过，约 66s，生成 ≥30 文件且 Contents.json 含 ipad/ios-marketing/XML/ZIP）；`pnpm typecheck`、`pnpm test` 12、`pnpm build`、Playwright 6 通过。**Gate 缺口**：尚未在 Xcode/Android Studio 样例工程中实机导入，逐像素尺寸断言与 JPEG 质量差异留 W6 打包/验收。


**W5 实施记录（2026-12-05）**：W5-01/02/03 代码完成。UUID：`uuid` 启用 `v7` feature，后端 `v7` 改用 `Uuid::now_v7()`，不再以 v4 冒充；新增 v4/v7 版本位测试。密码：重写为 `OsRng` + 每类至少一个 + 无偏 Fisher–Yates，长度 4–128、数量 1–100、字符集为空/类数大于长度均返回明确错误；新增长度/字符集/排除易混/越界测试。i18n：`pages.*` 覆盖文件信息、包解析、签名、尺寸、圆角、图标、UUID、密码、下载弹窗；`zh-CN`/`en-US` 键集合由 Vitest 做深度一致性断言；Playwright 逐路由扫描英文页面，断言无 `pages.` 裸键、无中文 UI 文案（语言选择器原生标签“简体中文”除外）。验证：`cargo test --lib` 16 通过、1 个慢速图标包测试 ignored；`cargo fmt --check`、`pnpm typecheck`、`pnpm test` 13、`pnpm build`、Playwright 7 通过。**遗留**：Rust 后端错误字符串仍为中文，前端错误码映射/本地化留 W6；两语言人工逐页走查未做，当前由自动扫描覆盖。

### 第 5 周：UUID/密码修正 + 全量 i18n + 联调

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W5-01 | UUID：v4 保留；v7 用 `uuid` 的 v7 feature 真实实现，或移除 v7 选项；格式选项保持 | FR-04 | 版本位/时间戳正确；10k 无重复；UI 与后端一致 | 0.5 |
| W5-02 | 密码：Fisher-Yates 无偏洗牌；每类至少一个；长度边界；强度按熵计算；批量不重复展示 | FR-05 | 长度/字符集/排除规则断言；10k 分布抽样；无越界 panic | 1 |
| W5-03 | 全量文案抽取：所有页面/组件/toast/错误迁到 `src/locales`；英文翻译；日期/数字/文件大小用 `Intl` | FR-20 完成 | 两语言逐页走查；`grep` 页面无硬编码中文；`ja-JP` 仅加资源即可跑通 | 2.5 |
| W5-04 | 前后端联调：失败路径（损坏包/无权限/磁盘满）、空状态、加载态、长文件名、Windows 路径 | 稳定交互 | 手工矩阵通过；错误不吞 | 1 |

**周 Gate**：全部页面中英切换无遗漏；FR-01~FR-08 的验收用例全部通过。

### 第 6 周：E2E、性能、打包、发布候选

| 任务 | 内容 | 产出 | 验证 | 人日 |
|---|---|---|---|---|
| W6-01 | Playwright：首页、文件信息、APK 解析、签名、图标生成 5 条关键路径（mockIPC）；Vitest 覆盖格式化/强度/语言 | E2E + 单测 | CI 跑通；关键路径无 JS 错误 | 1 |
| W6-02 | 性能与安全：100MB APK <5s（release）；1GB 哈希可取消；ZIP 炸弹/路径穿越/超大图片拒绝；无网络请求 | 性能/安全报告 | 基准脚本输出；抓包无外联 | 1 |
| W6-03 | 打包：macOS `.dmg`、Windows `.msi`/`.exe`；未签名说明；版本 0.1.0；两平台冒烟 | 发布候选 | 安装/启动/核心流程通过；Gatekeeper/SmartScreen 说明 | 1 |
| W6-04 | 文档：README 快速开始、已知限制、fixtures 来源与许可证、发布检查清单 | 文档 | 新机器按 README 可跑 | 0.5 |
| — | 缓冲 | — | — | 1.5 |


**W6 实施记录（2026-12-05）**：W6-01/02/03/04 完成。CI 补齐四类 job：`frontend`（typecheck/Vitest/build）、`rust`（fmt + `clippy -D warnings` + test）、`oracle`（Android build-tools 校验 fixtures）、`e2e`（Playwright）；新增 tag/workflow_dispatch 触发的 `bundle` matrix（macOS/Windows，上传未签名产物），并修复 6 个既有 clippy 警告。新增 `scripts/make-fixtures.sh` 生成 signed-v2/signed-v3/unsigned/tampered/corrupted/adaptive-icon 六个自建 APK（无第三方内容），`tests/fixtures/apk/README.md` 记录来源/许可/预期字段；Rust fixture 测试覆盖 manifest/resources/v2/v3/拒绝路径。新增 `scripts/verify-fixtures.sh`，CI `oracle` 用 `aapt2 dump badging` + `apksigner verify -v` 交叉验证。性能：新增 ignored `hashes_100mb_under_5s`，本机 release 实测 0.89s（100MB，MD5+SHA-1+SHA-256）；ZIP 路径穿越/压缩比限制已有测试。Playwright 新增 mockIPC 文件信息、包解析、签名三条关键路径，共 10 条。打包：`pnpm tauri build` 本机成功，macOS `.app` 21.00 MiB、`.dmg` 6.81 MiB；`tauri.conf.json` 改用 `pnpm` hooks，identifier 改为 `com.releaseassistant.desktop`。验证：`cargo test --lib` 19 通过 + 1 ignored；`cargo fmt --check`、`cargo clippy --all-targets -- -D warnings`、`pnpm typecheck`、`pnpm test` 13、`pnpm build`、Playwright 10 通过。**Gate 缺口**：Windows 安装包未在本机构建/冒烟；20 个真实 APK 回归、两平台手工矩阵、Xcode/Android Studio 图标导入未执行；后端错误文案仍为中文。

**W7-01 实施记录（2026-12-06）**：新增 `src-tauri/examples/inspect_apk.rs` 与 `scripts/regression-apks.py`，通过公开的 `inspect_apk_report` 输出不含图标 base64 的 JSON，逐包对比 `aapt2 dump badging` 的 package/version/SDK/label/权限/架构，以及 `apksigner verify --print-certs` 的 v1/v2/v3/v3.1/v4 与证书 SHA-1/SHA-256；支持 `--min-samples` 强制样本数。真实样本为 18 个 F-Droid 开源 APK + 2 个本机应用 APK（共 432MB，因体积与许可证不提交，脚本可复现）。首轮 7/20 通过，定位并修复两个解析缺陷：① `rusty_axml::get_requested_permissions` 只读 `uses-permission`，漏掉 `uses-permission-sdk-23`（F-Droid 的 `ACCESS_COARSE_LOCATION`）；② 未补 `WRITE_EXTERNAL_STORAGE` 隐含的 `READ_EXTERNAL_STORAGE`，导致 13 个包与 aapt2 不一致。另将 `extract_app_icon` 的调试输出从 stdout 改为 stderr，避免污染 CLI JSON。复跑 20/20 全部一致。验证：`cargo test --lib` 20 通过 + 2 ignored；`pnpm typecheck`、`pnpm test`（13）、`pnpm build` 保持通过。**剩余**：错误码本地化、两平台核心流程手工矩阵仍待 W7 其余项。

**W7-02 实施记录（2026-12-06）**：CI `bundle` job 增加安装器冒烟步骤。macOS：`hdiutil verify` 校验 DMG、挂载并复制 `.app`、直接启动可执行文件，8 秒后确认进程仍存活；Windows：NSIS 静默安装（`/S`），在 `%LOCALAPPDATA%\Release Assistant` 等目录定位主程序，启动 10 秒后确认进程未退出，再结束进程。本机重新执行 `pnpm tauri build`，macOS `.app` 20.97 MiB、`.dmg` 6.80 MiB，DMG 挂载+启动冒烟通过。临时 tag `v0.1.0-w7.2` 触发 CI run `47541199997`，6 个 job 全部成功，其中 macOS bundle 第 9 步、Windows bundle 第 10 步均为 `success`；Windows 产物同时包含 `msi/Release Assistant_0.1.0_x64_en-US.msi`（7,024,640 B）与 `nsis/Release Assistant_0.1.0_x64-setup.exe`（4,722,146 B）。冒烟通过后已删除临时 tag。**边界**：CI 只验证安装后可启动，不替代两平台核心流程手工矩阵；Windows 上未验证文件选择、解析、导出等交互。

**W7-03 实施记录（2026-12-06）**：**验收口径**：用户于 2026-12-06 明确接受 iOS 按 `actool` 资源级验收；完整 Xcode 工程构建需安装 iOS 26.5 runtime，因本机磁盘空间不足不再作为发布 Gate。

新增 `src-tauri/examples/icon_pack.rs` 复用图标包生成。验收发现并修复两个真实缺陷：① iOS 全部 PNG 带 alpha 通道（即使像素不透明），被 App Store 视为无效；新增 `write_png_rgb`/`push_ios_file`，iOS 改为 RGB PNG，17 个图标全部 `hasAlpha: no`。② `Contents.json` 含 iOS 10+ 不适用 的 iPad `76x76@1x`，Xcode 报 "Inapplicable Content"；已移除，保留 17 个有效条目。Android：AGP 9.3.3 + Gradle 9.5 最小样例复制 `android/res`，`:app:assembleDebug` 成功（4m38s，33 tasks，无 warning），APK 995K；`aapt2` 确认所有 `application-icon-*` 指向 `mipmap-anydpi-v26/ic_launcher.xml`，5 组密度 48/72/96/144/192、adaptive foreground 108/162/216/324/432、drawable 432、商店 512 尺寸全部核对。iOS：`actool` 编译无尺寸/alpha/`Contents.json`/adaptive 告警，但本机 Xcode 26.5 只有 iOS 18.3 runtime（22D8075），与 26.5 SDK（23F73）不匹配，`xcodebuild` 报 "iOS 26.5 is not installed"，完整 Xcode 工程构建未完成。验证：`cargo test --lib` 20 通过 + 2 ignored；`cargo clippy --all-targets -- -D warnings`、`pnpm typecheck`、`pnpm test`（13）、`pnpm build` 通过。

**W7-04 实施记录（2026-12-06）**：新增 ignored `hash_tests::hashes_1gb_and_cancels_midflight`，用 sparse 1GiB 文件（物理占用 0B）做 release 验证：MD5/SHA-1/SHA-256 全量计算 13.20s，SHA-256 `49bc20df15e412a64472421e13fe86ff1c5165e18b2afccf160d4dc19fe68a14` 与 `shasum -a 256` 完全一致；第二轮在进度达到 64MB 时写入取消标记，返回 `HASH_CANCELLED`。新增 `hash_tests::handles_unicode_space_and_long_paths`，覆盖中文目录/文件名、空格与超过 200 字符的嵌套路径；文件信息页路径已是 `break-all`，进度/取消通过 `spawn_blocking` + `hash-progress` 事件不阻塞 UI。验证：`cargo test --lib` 21 通过 + 3 ignored；`cargo clippy --all-targets -- -D warnings`、`cargo fmt --check`、`pnpm typecheck`、`pnpm test`（13）、`pnpm build` 通过。

**W7-05 实施记录（2026-12-06）**：后端新增 `with_error_code` 统一前缀，设置、APK 解析、图片、图标包、UUID、签名、文件写入、本地存储的用户可见错误均带 `CODE:`；前端新增 `src/lib/errors.ts`（解析 `CODE: detail`、映射 `errors.codes.*`，未知错误回退 `errors.unknown`），32 个错误码补齐中英文文案。新增 `ToastProvider` 并挂载到 App，下载弹窗与 UUID 页面改用 Toast，删除 `alert`；文件信息、包解析、签名、尺寸、圆角、图标、设置保存的原始错误改为本地化文案，技术 detail 只进 console。错误映射单测 5 个，Vitest 18 通过；Playwright 10 通过（含两语言全路由无 `pages.` 裸键、无中文 UI）；`cargo test --lib` 21 通过 + 3 ignored，clippy/fmt/typecheck/build 通过。**边界**：后端 detail 仍是中文技术串（不直接展示）；真人视觉走查并入 W7-06 发布前清单。

**W7-06 实施记录（2026-12-06）**：确认 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 版本均为 `0.1.0`；新增 `docs/ReleaseNotes.md`（功能、验证、已知限制、升级说明），README 更新已知限制并链接发布说明；ReleaseChecklist 同步本地已完成项。打 annotated tag `v0.1.0` 并推送，触发 CI `bundle` 重新构建 macOS/Windows 未签名安装包并执行安装/启动冒烟。tag CI run `47548839689` 全部 6 个 job 成功（Frontend、Rust、Playwright、Android fixtures oracle、Bundle macOS、Bundle Windows）；产物 `release-assistant-macos-latest` 6,785,691 B、`release-assistant-windows-latest` 11,474,150 B。

**W7-06 补充（2026-12-06，过期证书）**：新增 `tests/fixtures/apk/expired.apk`（2020 年过期证书，v2 only）与 `flags_expired_certificate_without_rejecting_the_signature` 测试。关键结论：APK 签名本身仍通过密码学校验，`apksigner` 也判 `Verifies: true`；Android 安装不要求签名证书在有效期内，因此实现为 `expired`/`not_yet_valid` 字段 + UI 橙色警告，而不是把签名误判为无效。`make-fixtures.sh` 可重建该 fixture，`verify-fixtures.sh` 仍校验其 v2 签名。验证：`cargo test --lib` 22 通过 + 3 ignored；Playwright 10 通过（mock 签名页断言过期警告）；Vitest 18、typecheck、build 通过。

**发布 Gate**：CI 全绿；两平台安装包可启动；20 个真实 APK 回归通过；零 P0 缺陷。

### 第 7 周：发布缓冲（2.5 天）

不排新功能，只做回归、缺陷修复、安装包复验和发布说明；如果前 6 周超期，这里吸收；如果按期完成，则提前发布。

**发布前必须完成（硬性清单）**：

| 编号 | 任务 | 通过标准 |
|---|---|---|
| W7-01 | 20 个真实 APK 回归：package/version/SDK/permissions 对比 `aapt2`，签名 SHA-1/SHA-256 对比 `apksigner` | 已完成 2026-12-06：20/20 零差异；未签名/篡改/损坏由 6 个 fixtures 覆盖 |
| W7-02 | Windows 安装包构建/启动冒烟，macOS 安装包复验 | 已完成 2026-12-06：CI 两平台安装+启动冒烟通过；核心流程由手工矩阵覆盖 |
| W7-03 | 将导出的 iOS/Android 图标包导入 Xcode/Android Studio 样例工程 | 已完成 2026-12-06（iOS 按 actool 资源级验收）：Android 样例构建通过；iOS actool 零资源告警、全部无 alpha；完整 Xcode 工程因 runtime/磁盘限制经用户确认豁免 |
| W7-04 | 1GB 文件哈希与取消、长路径/中文路径/空格路径 | 已完成 2026-12-06：1GiB release 13.20s，SHA-256 与 `shasum` 一致；64MB 处取消成功；中文/空格/长路径测试通过 |
| W7-05 | 错误码/Toast 收口、后端错误文案本地化、中英文人工走查 | 已完成 2026-12-06（自动化）：32 个错误码中英文映射；Toast/统一错误组件；两语言全路由扫描无裸键/中文；真人视觉走查并入 W7-06 发布前检查 |
| W7-06 | 版本号、README 已知限制、发布说明、tag | 已完成 2026-12-06：版本 0.1.0 三处一致；README/ReleaseNotes/Checklist 更新；tag `v0.1.0` |

**发布 Gate（更新）**：CI 全绿；两平台安装包可启动；20 个真实 APK 回归 0 差异；图标包可导入；1GB/取消通过；零 P0 缺陷。

## 6. 验证方案（可执行）

### 6.1 Rust 测试

```bash
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

必须覆盖：

- manifest 解析：包名/版本/SDK/权限/应用名/图标引用。
- ARSC：默认语言字符串、density 选择、无资源回退。
- ZIP 安全：条目数、单条大小、总大小、压缩比、`../` 路径。
- 签名：v2/v3 正确、未签名、篡改、证书过期提示、v1 不误报。
- UUID：v4/v7 版本位、格式、批量唯一性。
- 密码：长度、字符集、排除易混、每类至少一个、无偏洗牌。
- 图片：尺寸、模式、圆角 alpha、格式编码。

### 6.2 Fixtures 与 oracle

`tests/fixtures/apk/` 至少包含：

| 文件 | 用途 | 来源/许可 |
|---|---|---|
| `signed-v2.apk` | v2 验签、基础解析 | 自建样例或 F-Droid APK，记录来源与许可证 |
| `signed-v3.apk` | v3/v3.1 验签 | 同上 |
| `unsigned.apk` | 未签名拒绝 | 自建（zip 打包） |
| `tampered.apk` | 篡改后拒绝 | 由 signed-v2 修改一个条目生成 |
| `adaptive-icon.apk` | 自适应图标/资源表 | 自建或开源样例 |
| `corrupted.apk` | 错误路径 | 截断文件 |
| `large-100mb.apk` | 性能 | 脚本生成，不入库 |

CI 使用 Android build-tools 作为 oracle：

```bash
aapt2 dump badging fixture.apk > actual.txt
apksigner verify --print-certs fixture.apk
```

将关键字段写入 `tests/golden/*.json`，Rust 集成测试逐字段比对；oracle 只在 CI 跑，不进入安装包。

### 6.3 前端测试

```bash
pnpm typecheck
pnpm test              # Vitest + Testing Library
pnpm build
pnpm exec playwright test
```

Playwright 使用 Tauri `mockIPC` 模拟 `invoke`，覆盖：

- 首页 → 文件信息 → 选择文件 → 哈希展示。
- 包解析 → fixtures 结果 → 复制 JSON。
- 签名 → 已验证/未签名/篡改三种状态。
- 图标生成 → 选择规格 → 生成 → 下载。
- 设置 → 切英文 → 刷新 → 仍为英文。

### 6.4 手工验收矩阵

| 场景 | macOS 14/15 | Windows 10/11 |
|---|---|---|
| 首次启动、无网络 | 必须 | 必须 |
| 1GB 文件哈希 + 取消 | 必须 | 必须 |
| 5 个 APK fixtures | 必须 | 必须 |
| 中文/英文切换 + 重启 | 必须 | 必须 |
| 图标包导入 Android Studio/Xcode | 必须 | 必须 |
| 未签名/篡改 APK 拒绝 | 必须 | 必须 |
| 长路径/中文路径/空格路径 | 必须 | 必须 |

### 6.5 CI

新增 `.github/workflows/ci.yml`：

1. `frontend`：`pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm test`、`pnpm build`。
2. `rust`：Ubuntu 安装 Tauri 依赖，`cargo fmt --check`、`clippy -D warnings`、`cargo test`。
3. `e2e`：`pnpm build` + `playwright test`（mockIPC，不需要真 Tauri）。
4. `bundle`：`workflow_dispatch`/tag 触发，matrix `macos-latest`/`windows-latest` 执行 `pnpm tauri build`，上传未签名产物。

现有 `.github/workflows/playwright.yml` 只跑 `playwright.dev` 示例，需替换或删除。

## 7. 完成定义（DoD）

一个功能只有同时满足以下条件才算完成：

- 功能验收标准逐条通过，且有自动化测试或可复现的手工步骤。
- 新增/修改的 Rust 代码有单测；解析/签名有 fixtures 回归。
- 前端文案全部走 i18n；无硬编码中文/英文。
- 错误路径有明确错误码和用户可读提示；不 `unwrap` 用户输入。
- 不新增网络请求；不把安装包内容上传。
- `cargo fmt/clippy/test`、`pnpm typecheck/test/build`、Playwright 全绿。
- 在 macOS 与 Windows 各做一次冒烟。
- 更新 `docs/Mvp.md` 状态、README 已知限制。

## 8. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| `apksig-rs` API/覆盖率不足 | 签名模块延期或错误 | 第 3 周先做 1 天 spike；不满足则退回自实现 v2/v3 的核心校验，或改用 `apk-info` 的签名块解析 + 自校验 |
| ARSC 解析边界多（多语言、density、adaptive） | 应用名/图标错误 | 先覆盖默认配置 + 常见 density；异常回退包名/默认图标并显示 warning；fixtures 覆盖 |
| i18n 全量抽取工作量大 | 第 5 周挤压 | 第 1 周先搭骨架，开发时新文案直接进资源；最后一周只做补漏 |
| 图标平台规范变化/细节多 | 导入失败 | 以 Android Studio/Xcode 实际导入为验收；生成前展示目录预览 |
| Tauri 两平台构建环境差异 | 打包失败 | 第 1 周就加 CI bundle 草案，尽早暴露 WebKitGTK/NSIS 问题 |
| 未签名分发被系统拦截 | 用户无法安装 | README 写明 macOS 右键打开、Windows SmartScreen；不做公证/签名（PRD 约束） |
| 范围蔓延（AAB、v1、批量） | 7 周目标失守 | 以第 4 节决策为准；新增需求进 1.1 列表 |

## 9. 下一步（确认后立即执行）

1. 你确认第 4 节 D1–D4；如果 D1 选 B 或 D2 选“进”，我先把追加任务写入本文并重排周期。
2. 按第 1 周 W1-01 开始清理模板与登录；这是后续所有页面改造的前提。
3. 第 1 周结束前交付：可启动的干净应用壳、语言切换、设置持久化、测试/CI 骨架。
4. 第 2 周开始 APK 解析；第 3 周签名；第 4 周图片/图标；第 5 周 i18n 收口；第 6 周打包；第 7 周缓冲与发布。
