# 架构

## 1. 技术栈与约束

Tauri 2 + React + TypeScript + shadcn/ui + Tailwind CSS。Rust 侧负责解析、哈希与图片处理，前端通过 `invoke()` 调用 command。

项目集成 Playwright，新功能或修改需要补齐单元测试、集成测试与 e2e 测试。

最终采用 GitHub Actions 进行跨平台打包。本项目是个人项目，负担不起签名与公证费用，因此不做代码签名或公证。

## 2. 模块划分

解析相关代码集中在 `src-tauri/src/apk/`，`lib.rs` 只保留 command 注册与任务编排：

```
src-tauri/src/
  lib.rs                 # Tauri command、spawn_blocking、进度/取消、错误映射
  apk/
    mod.rs               # 入口、格式识别、公共模型、错误类型
    container.rs         # ZIP / XAPK / APKS 容器读取与安全限制
    manifest.rs          # APK 二进制 AndroidManifest.xml（AXML）
    resources.rs         # resources.arsc：应用名、图标
    signature.rs         # APK 签名块、v1/v2/v3/v3.1/v4
    aab.rs               # AAB 的 protobuf manifest 与资源表
```

现有代码全部在 `lib.rs` 中，按任务渐进拆分，命令参数与返回结构保持稳定，避免前端同步大改。

### 2.1 候选依赖

| 能力 | 候选 | 说明 |
| --- | --- | --- |
| AXML | `rusty-axml` | 现有依赖，继续使用 |
| ARSC | `resand` / `abxml` | `resand` 较新，`abxml` 更老；以真实语料验证后再定 |
| 签名 | `apksig-rs` | 必须先通过固定语料对拍；必要时自实现 v2/v3 摘要校验 |
| AAB | `prost` + AOSP proto | 锁定 proto 定义版本，避免格式漂移 |
| ZIP | `zip` | 现有依赖，外围补条目数/大小/压缩比限制 |
| 图标 | `image` | 现有依赖，解码前限制像素与输出字节 |
| 哈希/证书 | `sha1` / `sha2` / `ring` 或 `rsa` / `ecdsa` / `x509-parser` | 具体组合在 P-04 确定 |

所有新增依赖需确认许可证与 MSRV，避免引入与项目分发方式不兼容的许可。

## 3. ADR-001：Android 解析采用纯 Rust

- 状态：已采纳
- 日期：2026-12-05

### 背景

- 目标平台为 Windows / macOS / Linux，通过 GitHub Actions 构建，不做签名或公证。
- 官方工具链中，aapt2 是各平台原生二进制；apksigner、apkanalyzer、bundletool 都依赖 JVM。
- AAB 的 manifest 与资源表是 protobuf 格式，aapt2 不能直接处理，官方路径是 bundletool（Java）。
- 若随安装包内置工具链，需要为三个平台准备 sidecar 与 JRE，体积、许可、Gatekeeper 与更新成本都显著增加。
- Rust 生态已能覆盖 AXML、ARSC 与 APK 签名校验，AAB 可用 `prost` 解析。

### 决策

1. Android 解析全部在 Rust 进程内完成，不随安装包分发 Android SDK build-tools、apksigner、apkanalyzer、bundletool 或 JRE。
2. 官方工具不随包分发：CI 中作为基准对拍，本机精确模式仅使用用户已安装的 SDK。
3. 本机检测到用户已安装 Android SDK 时，可提供可选的「精确模式」；默认关闭，不作为依赖。
4. 无法完成的校验必须显式标记为「未知 / 未通过」，禁止用启发式结果冒充「已验证」。
5. 依赖锁定版本；`apksig-rs` 必须通过固定语料对拍后再作为默认实现，必要时自实现 v2/v3 摘要校验或 vendor/fork。

### 理由

- 单二进制分发，无 JVM、无额外可执行文件，安装包更小，macOS 上不会引入嵌套未签名二进制。
- 全程离线、进程内处理，符合「不上传文件、不发起网络请求」的产品约束。
- 许可与更新链路简单，不受 Android build-tools 版本与三平台路径差异影响。
- 代价是解析正确性需要自己保证，通过 CI 对拍与负向用例缓解。

### 影响

- 正面：安装体验简单；无 Java 运行时依赖；解析逻辑可控、可测试。
- 负面：需要自行维护 AXML / ARSC / 签名 / AAB 解析；格式变体多，边界用例需要持续补语料；`apksig-rs` 较新，存在成熟度风险。

### 备选与回退

- 全内置 aapt2 + apksigner + JRE：开发最快、结果最权威，但分发成本高，不采用。
- 只内置 aapt2（原生，无 JRE）：若 ARSC 解析在真实语料上稳定不下来，作为应用名/图标的回退方案；签名仍用纯 Rust。这是 fallback，不是默认路径。
- 调用用户本机 SDK：作为可选「精确模式」，由用户显式启用。

## 4. 解析流程

### 4.1 格式识别

- 同时检查文件后缀与 ZIP 结构，不能只信后缀。
- `.apk`：PRD FR-02 的范围，单 APK。
- `.xapk`：现有代码已支持，保留兼容；读取 `manifest.json` 定位 base APK。
- `.apks`：预留能力（读取 `toc.pb`，优先 `splits/base-master.apk` 或 `universal.apk`），是否进入 M1 由排期决定。
- `.aab`：PRD FR-02 的范围；读取 base module 的 `manifest/AndroidManifest.xml` 与 `resources.pb`。
- 拒绝加密 ZIP；所有容器读取都经过统一的大小与数量限制。

### 4.2 Manifest

- APK：解析 `AndroidManifest.xml` 的 AXML，提取包名、`versionCode` / `versionName`、`uses-sdk`、权限、四大组件、`application` 的 label/icon 引用。
- AAB：解析 `base/manifest/AndroidManifest.xml` 的 protobuf，字段语义与 APK 对齐；首版只处理 base module。
- 缺失字段返回明确的「未声明」状态，不用空字符串或猜测值填充。

### 4.3 资源

- APK：解析 `resources.arsc`，把 `@string/app_name`、`@mipmap/ic_launcher` 等引用解析为实际值。
- 应用名按「当前语言 → 默认语言 → 资源默认配置」回退；找不到时回退包名并标记。
- 图标优先选择匹配密度的 PNG；只有 adaptive icon 时，解析前景/背景并合成，失败则使用默认图标。
- AAB：解析 `base/resources.pb`，语义与 ARSC 对齐；文件型资源从 AAB 内对应路径读取。
- 图标返回前限制像素与字节大小，避免图片解压炸弹。

### 4.4 签名

- v2 / v3 / v3.1：解析 APK Signing Block，校验内容摘要、证书链与签名算法，收集所有 signer。
- v1：校验 `META-INF/MANIFEST.MF`、`.SF` 与 `.RSA/.DSA/.EC`，验证 JAR 条目摘要与签名证书。
- v4：需要独立 `.idsig` 文件；首版只做检测与提示，不声称已验证。
- 输出每种方案的「已验证 / 未通过 / 未知」、证书主体、颁发者、有效期、算法、SHA-1 / SHA-256 指纹。
- debug / release 判断基于证书主体等特征，仅作为提示，不作为安全结论。

### 4.5 聚合与输出

- 统一模型 `PackageInfo`：包名、应用名、版本、SDK、架构（ABI）、权限及分组、组件、文件大小、图标、签名信息。
- 架构从 APK 的 `lib/<abi>/` 或 AAB 的 native libs 提取。
- JSON 导出使用带版本号的稳定 schema，字段变更需同步更新前端与测试快照。

### 4.6 错误模型

- Rust 返回稳定错误码 + 参数，前端通过 i18n 映射为中文/英文文案。
- 错误分类：格式不支持、ZIP 损坏、Manifest 缺失/损坏、资源解析失败、功能不支持、文件过大、超时、已取消、签名未通过、签名未知。
- 解析失败不能导致应用崩溃，也不能返回半真半假的结果。

## 5. 安全与健壮性

- ZIP 限制默认值集中配置：条目数 ≤ 100,000、单条目解压 ≤ 1 GiB、总解压 ≤ 4 GiB、压缩比 ≤ 1000；正常 APK 远低于上限。
- 不把 ZIP 条目写入磁盘；未来如需落盘，必须校验路径，防止目录穿越。
- AXML / ARSC / protobuf 解析设置递归深度、字符串池与内存上限。
- 图片解码限制像素数与输出字节数。
- 所有解析任务支持超时与取消；Rust 侧用 `catch_unwind` 隔离 panic，panic 转换为解析错误。
- 不启动外部进程、不访问网络、不读取与输入包无关的文件。

## 6. 测试与对拍

- 每个解析器具备单元测试，使用最小化 fixture。
- 签名语料矩阵：未签名、仅 v1、v2、v3、v3.1、v4 + `.idsig`、多 signer、密钥轮换、篡改包、错误证书链、debug 证书。
- 容器语料：单 APK、XAPK、AAB base；split APK / APKS 在启用该能力时纳入。
- 异常语料：截断 ZIP、超大条目、畸形 AXML、畸形 ARSC、畸形 protobuf、图片炸弹。
- CI 安装 Android build-tools（仅 CI，不进安装包），用 `aapt2 dump badging`、`apkanalyzer`、`apksigner verify --print-certs`、`bundletool dump manifest` 作为 oracle，对比关键字段并保存 golden JSON；出现差异即失败。
- fixture 优先用 `aapt2 link` + `apksigner` 在 CI 生成，保证许可清晰；真实 APK/AAB 语料需记录来源与许可。
- 性能基准：100MB APK 在 release 构建下 5 秒内完成解析。
- Playwright 覆盖解析页的字段展示、签名状态、错误提示与中英文切换。
- 可选 nightly `cargo-fuzz` 覆盖 AXML / ARSC / 签名块解析。

## 7. M1 解析任务拆分

### 7.1 任务表

| ID | 任务 | 交付与验收 | 依赖 | 预估（人日） |
| --- | --- | --- | --- | --- |
| P-01 | 容器与格式识别 | 识别 apk/xapk/aab（apks 预留）；定位 base；ZIP 安全限制；损坏包稳定报错 | — | 1 |
| P-02 | APK Manifest 收敛 | AXML 解析包名/版本/SDK/权限及分组/组件/ABI；与 aapt2 对拍 | P-01 | 1–2 |
| P-03 | ARSC 应用名与图标 | label 引用与语言回退；图标密度选择与 adaptive 回退；与 `aapt2 dump badging` 对拍（AAB 用 bundletool） | P-02 | 2–3 |
| P-04 | 签名 v2/v3/v3.1 | 签名块解析、摘要校验、证书链、算法；篡改包识别；与 apksigner 对拍 | P-01 | 2–3 |
| P-05 | v1 JAR 验签 | MANIFEST.MF / SF / 签名块校验；证书提取；debug/release 提示 | P-04 | 1–2 |
| P-06 | v4 检测 | `.idsig` 检测与提示；不虚报为已验证 | P-04 | 0.5 |
| P-07 | AAB 解析 | BundleConfig.pb、base manifest、resources.pb；关键字段；与 bundletool 对拍 | P-01 | 3–5 |
| P-08 | 聚合模型与 JSON | 统一 PackageInfo（含 app_name / architectures / signature）；稳定错误码；JSON schema | P-02 ~ P-07 | 1 |
| P-09 | CI 对拍与语料 | workflow、fixture 矩阵、golden 比对、差异阻断 | P-02、P-04 | 2 |
| P-10 | 前端展示与 e2e | 解析页字段、图标、签名状态、错误提示；中英文；Playwright | P-08 | 2 |
| P-11 | 健壮性专项 | fuzz、超时/取消、ZIP 炸弹、图片炸弹测试 | P-01 ~ P-07 | 1 |

解析内核（P-01 ~ P-07、P-11）约 12–17 人日；含 CI 对拍与前端集成约 17–23 人日，单人约 4–5 周，AAB 与签名对拍是主要不确定性。

若 `apksig-rs` 未通过对拍，P-04 需追加约 3–5 人日自实现 v2/v3 摘要校验；对拍时间不能压缩。

### 7.2 顺序与并行

1. 第一周：P-01 → P-02，启动 P-04 与 P-09；P-03 在 P-02 后开始。
2. 第二周：完成 P-04 / P-05 / P-06 与 P-03，随后做 P-08。
3. 第三周：P-07（AAB）与 P-10（前端展示）并行。
4. 第四周：P-11、全量对拍、性能与异常语料，留出修复缓冲。

单人按 P-01 → P-02 → P-04 → P-05 → P-06 → P-03 → P-08 → P-07 → P-10 → P-11 执行；P-09 从第一周起随解析任务增量搭建，不要留到最后。两人可将签名与资源/AAB 拆开并行。

### 7.3 完成定义

- 固定 fixture 矩阵全部通过，支持字段与 oracle 无已知差异。
- 篡改包、未签名包、畸形包均得到明确结果，不崩溃、不误报「已验证」。
- 100MB APK 在 release 构建下 5 秒内完成解析。
- 干净环境（未安装 Android SDK / Java）下功能完整可用，证明无外部运行时依赖。
- JSON schema 与错误码有文档与快照测试；前端中英文文案完整。
- Playwright e2e 覆盖解析主流程与异常提示。

## 8. 后续与开放问题

- AAB 多模块、资源变体的首版覆盖范围，超出 base module 时如何提示。
- v4 `.idsig` 是否在 M1 提供完整校验，还是保持检测提示。
- 可选「精确模式」（检测本机 SDK）是否进入 M2。
- IPA 解析（FR-14）在 M3 的跨平台能力边界。
