use md5::Md5;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use uuid::Uuid;
use zip::ZipArchive;

pub mod apk;
pub mod images;

#[derive(Debug, Serialize, Deserialize)]
pub struct FileInfo {
    pub file_name: String,
    pub file_extension: String,
    pub file_size: u64,
    pub file_size_readable: String,
    pub file_path: String,
    pub modified_at: u64,
    pub md5: String,
    pub sha1: String,
    pub sha256: String,
}

#[derive(Default)]
struct HashCancellation(Arc<Mutex<HashSet<String>>>);

#[derive(Clone, Serialize)]
struct HashProgress {
    request_id: String,
    processed: u64,
    total: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub language: String,
    pub output_dir: String,
    pub theme: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: "system".to_string(),
            output_dir: String::new(),
            theme: "system".to_string(),
        }
    }
}

fn with_error_code(code: &str, message: String) -> String {
    let already_coded = message
        .split(':')
        .next()
        .map(|prefix| {
            !prefix.is_empty()
                && prefix
                    .chars()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
        })
        .unwrap_or(false);
    if already_coded {
        message
    } else {
        format!("{code}: {message}")
    }
}

fn settings_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("SETTINGS_PATH: 无法定位配置目录: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("SETTINGS_PATH: 创建配置目录失败: {e}"))?;
    Ok(dir.join("settings.json"))
}

#[tauri::command]
fn load_settings(app: tauri::AppHandle) -> Result<AppSettings, String> {
    let path = settings_file(&app)?;
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    let raw =
        std::fs::read_to_string(&path).map_err(|e| format!("SETTINGS_LOAD: 读取设置失败: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("SETTINGS_LOAD: 解析设置失败: {e}"))
}

#[tauri::command]
fn save_settings(settings: AppSettings, app: tauri::AppHandle) -> Result<(), String> {
    let path = settings_file(&app)?;
    let raw = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("SETTINGS_SAVE: 序列化设置失败: {e}"))?;
    std::fs::write(&path, raw).map_err(|e| format!("SETTINGS_SAVE: 保存设置失败: {e}"))
}

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
async fn get_file_info(
    file_path: String,
    request_id: Option<String>,
    app: tauri::AppHandle,
    cancellation: State<'_, HashCancellation>,
) -> Result<FileInfo, String> {
    let request_id = request_id.unwrap_or_default();
    let cancelled = cancellation.0.clone();
    tokio::task::spawn_blocking(move || {
        let result = hash_file_info(&file_path, &request_id, &cancelled, |processed, total| {
            let _ = app.emit(
                "hash-progress",
                HashProgress {
                    request_id: request_id.clone(),
                    processed,
                    total,
                },
            );
        });
        if !request_id.is_empty() {
            if let Ok(mut set) = cancelled.lock() {
                set.remove(&request_id);
            }
        }
        result
    })
    .await
    .map_err(|e| format!("HASH_TASK: 哈希任务执行失败: {e}"))?
}

fn hash_file_info(
    file_path: &str,
    request_id: &str,
    cancelled: &Arc<Mutex<HashSet<String>>>,
    on_progress: impl Fn(u64, u64),
) -> Result<FileInfo, String> {
    let path = Path::new(file_path);
    if !path.is_file() {
        return Err(format!("FILE_NOT_FOUND: 文件不存在: {file_path}"));
    }

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_string();
    let file_extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_string();
    let metadata =
        std::fs::metadata(path).map_err(|e| format!("FILE_IO: 无法读取文件信息: {e}"))?;
    let file_size = metadata.len();
    let file_size_readable = format_file_size(file_size);
    let modified_at = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0);

    let mut file = std::fs::File::open(path).map_err(|e| format!("FILE_IO: 无法打开文件: {e}"))?;
    let mut hasher_md5 = Md5::new();
    let mut hasher_sha1 = Sha1::new();
    let mut hasher_sha256 = Sha256::new();

    const CHUNK_SIZE: usize = 8 * 1024 * 1024;
    let mut buffer = vec![0u8; CHUNK_SIZE];
    let mut processed: u64 = 0;

    loop {
        if is_cancelled(cancelled, request_id) {
            return Err("HASH_CANCELLED: 已取消哈希计算".to_string());
        }

        let bytes_read = file
            .read(&mut buffer)
            .map_err(|e| format!("FILE_IO: 读取文件失败: {e}"))?;
        if bytes_read == 0 {
            break;
        }

        let chunk = &buffer[..bytes_read];
        hasher_md5.update(chunk);
        hasher_sha1.update(chunk);
        hasher_sha256.update(chunk);
        processed = processed.saturating_add(bytes_read as u64);

        if !request_id.is_empty() {
            on_progress(processed, file_size);
        }
    }

    Ok(FileInfo {
        file_name,
        file_extension,
        file_size,
        file_size_readable,
        file_path: file_path.to_string(),
        modified_at,
        md5: hex::encode(hasher_md5.finalize()),
        sha1: hex::encode(hasher_sha1.finalize()),
        sha256: hex::encode(hasher_sha256.finalize()),
    })
}

fn is_cancelled(cancelled: &Arc<Mutex<HashSet<String>>>, request_id: &str) -> bool {
    if request_id.is_empty() {
        return false;
    }
    cancelled
        .lock()
        .map(|set| set.contains(request_id))
        .unwrap_or(false)
}

#[tauri::command]
fn cancel_hash(
    request_id: String,
    cancellation: State<'_, HashCancellation>,
) -> Result<(), String> {
    cancellation
        .0
        .lock()
        .map_err(|e| format!("HASH_STATE: 无法访问取消状态: {e}"))?
        .insert(request_id);
    Ok(())
}

fn format_file_size(size: u64) -> String {
    const KB: u64 = 1024;
    const MB: u64 = KB * 1024;
    const GB: u64 = MB * 1024;

    if size >= GB {
        format!("{:.2} GB", size as f64 / GB as f64)
    } else if size >= MB {
        format!("{:.2} MB", size as f64 / MB as f64)
    } else if size >= KB {
        format!("{:.2} KB", size as f64 / KB as f64)
    } else {
        format!("{} Bytes", size)
    }
}

// Android 包信息结构
#[derive(Debug, Serialize, Deserialize)]
pub struct PackageInfo {
    pub package_name: String,
    pub app_name: Option<String>,
    pub app_icon_ref: Option<String>,
    pub app_icon_path: Option<String>,
    pub version_name: String,
    pub version_code: String,
    pub min_sdk_version: String,
    pub target_sdk_version: String,
    pub compile_sdk_version: String,
    pub permissions: Vec<String>,
    pub permission_groups: Vec<apk::manifest::PermissionGroup>,
    pub activities: Vec<String>,
    pub services: Vec<String>,
    pub receivers: Vec<String>,
    pub providers: Vec<String>,
    pub file_size: u64,
    pub file_size_readable: String,
    pub architectures: Vec<String>,
    pub icon_base64: Option<String>, // Base64 编码的图标
}

#[tauri::command]
async fn parse_android_package(file_path: String) -> Result<PackageInfo, String> {
    // 在新线程中执行同步 ZIP 操作，避免阻塞异步运行时
    let result = tokio::task::spawn_blocking(move || parse_android_package_sync(&file_path))
        .await
        .map_err(|e| format!("APK_PARSE: 任务执行失败: {e}"))?;
    result.map_err(|e| with_error_code("APK_PARSE", e))
}

fn parse_android_package_sync(file_path: &str) -> Result<PackageInfo, String> {
    let path = Path::new(file_path);
    if !path.is_file() {
        return Err(format!("FILE_NOT_FOUND: 文件不存在: {file_path}"));
    }

    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    if extension == "xapk" {
        return parse_xapk_file(path);
    }
    if extension == "aab" {
        return Err("AAB_UNSUPPORTED: MVP 暂不支持 AAB，将在 1.1 提供".to_string());
    }
    if extension == "apks" {
        return Err("APKS_UNSUPPORTED: 暂不支持 .apks 安装包集合".to_string());
    }

    let metadata = std::fs::metadata(path).map_err(|e| format!("FILE_IO: 无法读取文件: {e}"))?;
    let file_size = metadata.len();
    let info = apk::parse_apk(path)?;
    let resources =
        apk::resources::resolve(path, info.app_label_ref, info.app_icon_ref).unwrap_or_default();
    let app_name = info.app_label.or(resources.label);
    let icon_base64 = resources
        .icon_data
        .map(|data| image_data_uri(&data))
        .or_else(|| extract_app_icon(path));
    let architectures = detect_architectures(path);

    Ok(PackageInfo {
        package_name: info.package_name,
        app_name,
        app_icon_ref: info.app_icon_ref.map(|v| format!("0x{v:08x}")),
        app_icon_path: resources.icon_path,
        version_name: non_empty(info.version_name),
        version_code: non_empty(info.version_code),
        min_sdk_version: non_empty(info.min_sdk_version),
        target_sdk_version: non_empty(info.target_sdk_version),
        compile_sdk_version: non_empty(info.compile_sdk_version),
        permissions: info.permissions,
        permission_groups: info.permission_groups,
        activities: info.activities,
        services: info.services,
        receivers: info.receivers,
        providers: info.providers,
        file_size,
        file_size_readable: format_file_size(file_size),
        architectures,
        icon_base64,
    })
}

fn image_data_uri(data: &[u8]) -> String {
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    let mime = if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if data.len() >= 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP" {
        "image/webp"
    } else if data.starts_with(&[0xff, 0xd8, 0xff]) {
        "image/jpeg"
    } else {
        "image/png"
    };
    format!("data:{mime};base64,{}", BASE64.encode(data))
}

fn detect_architectures(path: &Path) -> Vec<String> {
    let Ok(archive) = apk::container::open(path) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for name in archive.file_names() {
        let Some(rest) = name.strip_prefix("lib/") else {
            continue;
        };
        let Some(abi) = rest.split('/').next() else {
            continue;
        };
        if !abi.is_empty() && !found.iter().any(|v| v == abi) {
            found.push(abi.to_string());
        }
    }
    const ORDER: &[&str] = &[
        "arm64-v8a",
        "armeabi-v7a",
        "armeabi",
        "x86",
        "x86_64",
        "riscv64",
        "mips64",
        "mips",
    ];
    found.sort_by_key(|abi| {
        ORDER
            .iter()
            .position(|known| known == abi)
            .unwrap_or(ORDER.len())
    });
    found
}

fn non_empty(value: String) -> String {
    if value.is_empty() {
        "未指定".to_string()
    } else {
        value
    }
}

// 解析 XAPK 文件
/// Machine-readable APK report used by the release regression harness.
/// This is intentionally not a Tauri command; it must not ship UI behavior.
#[doc(hidden)]
pub fn inspect_apk_report(file_path: &str) -> Result<serde_json::Value, String> {
    let info = parse_android_package_sync(file_path)?;
    let signature = apk::signature::verify(Path::new(file_path));
    let mut package = serde_json::to_value(&info).map_err(|e| format!("REPORT_SERIALIZE: {e}"))?;
    if let Some(object) = package.as_object_mut() {
        object.remove("icon_base64");
    }
    Ok(match signature {
        Ok(report) => serde_json::json!({
            "package": package,
            "signature": report,
        }),
        Err(error) => serde_json::json!({
            "package": package,
            "signature": null,
            "signature_error": error,
        }),
    })
}

fn parse_xapk_file(xapk_path: &Path) -> Result<PackageInfo, String> {
    use std::env;
    use std::io::Write;

    // 打开 XAPK 文件（ZIP 格式）
    let file = std::fs::File::open(xapk_path).map_err(|e| format!("无法打开 XAPK 文件: {}", e))?;
    let xapk_archive = ZipArchive::new(file).map_err(|e| format!("无法解析 XAPK 文件: {}", e))?;

    eprintln!("  XAPK 文件包含 {} 个文件", xapk_archive.len());

    // 首先列出 XAPK 中的所有文件
    eprintln!("\n  📋 XAPK 文件列表:");
    let xapk_files: Vec<String> = xapk_archive.file_names().map(|s| s.to_string()).collect();
    for (index, filename) in xapk_files.iter().enumerate() {
        if index < 20 || filename.ends_with(".apk") || filename.ends_with(".json") {
            eprintln!("    {}: {}", index + 1, filename);
        }
    }

    // 查找 APK 文件（按优先级）
    let apk_priority = [
        "base.apk",              // 最常见
        "split_config.base.apk", // 某些 XAPK 的命名
        "master.apk",            // 备选名称
    ];

    let mut target_apk_name: Option<String> = None;

    // 首先尝试优先级列表中的名称
    for priority_name in &apk_priority {
        if xapk_files.iter().any(|f| f == priority_name) {
            target_apk_name = Some(priority_name.to_string());
            eprintln!("\n  ✅ 找到优先级 APK: {}", priority_name);
            break;
        }
    }

    // 如果没找到，查找任意 .apk 文件
    if target_apk_name.is_none() {
        eprintln!("\n  🔍 查找任意 APK 文件...");
        for filename in &xapk_files {
            if filename.to_lowercase().ends_with(".apk") {
                target_apk_name = Some(filename.clone());
                eprintln!("  ✅ 找到 APK: {}", filename);
                break;
            }
        }
    }

    let apk_name = target_apk_name.ok_or_else(|| {
        format!(
            "XAPK 文件中未找到任何 APK 文件。文件列表:\n{}",
            xapk_files
                .iter()
                .take(30)
                .enumerate()
                .map(|(i, f)| format!("  {}. {}", i + 1, f))
                .collect::<Vec<_>>()
                .join("\n")
        )
    })?;

    eprintln!("\n  📦 准备解析: {}", apk_name);

    // 重新打开 XAPK 文件（因为之前已经遍历过文件列表）
    let file =
        std::fs::File::open(xapk_path).map_err(|e| format!("无法重新打开 XAPK 文件: {}", e))?;
    let mut xapk_archive =
        ZipArchive::new(file).map_err(|e| format!("无法重新解析 XAPK 文件: {}", e))?;

    let mut apk_file = xapk_archive
        .by_name(&apk_name)
        .map_err(|e| format!("无法读取 {}: {}", apk_name, e))?;

    eprintln!("  APK 大小: {} bytes", apk_file.size());

    // 创建临时目录
    let temp_dir = env::temp_dir();
    let temp_apk_path = temp_dir.join(format!(
        "release_assistant_xapk_{}_{}.apk",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs()
    ));

    eprintln!("  提取 APK 到临时文件: {:?}", temp_apk_path);

    // 提取 APK 到临时文件
    let mut temp_file =
        std::fs::File::create(&temp_apk_path).map_err(|e| format!("无法创建临时文件: {}", e))?;

    let mut buffer = Vec::new();
    apk_file
        .read_to_end(&mut buffer)
        .map_err(|e| format!("读取 APK 失败: {}", e))?;

    temp_file
        .write_all(&buffer)
        .map_err(|e| format!("写入临时文件失败: {}", e))?;

    eprintln!("  APK 提取完成，开始解析...");

    // 解析提取的 APK
    let result = parse_android_package_sync(temp_apk_path.to_str().ok_or("临时文件路径无效")?);

    // 清理临时文件
    let _ = std::fs::remove_file(&temp_apk_path);
    eprintln!("  ✅ 临时文件已清理");

    result
}

// 提取应用图标并返回 Base64 编码
// 需要传入文件路径以重新打开 ZIP，避免读取冲突
// 按分辨率从高到低查找 ic_launcher 开头的 PNG 图片
fn extract_app_icon(file_path: &Path) -> Option<String> {
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};

    // 重新打开 ZIP 文件以避免读取冲突
    let file = std::fs::File::open(file_path).ok()?;
    let mut archive = ZipArchive::new(file).ok()?;

    eprintln!("🔍 开始提取应用图标...");
    eprintln!("📁 APK 文件路径: {:?}", file_path);

    // 首先列出 ZIP 中所有文件，帮助调试
    eprintln!("\n📋 ZIP 中的所有文件 (前 100 个):");
    let zip_names: Vec<String> = archive.file_names().map(|s| s.to_string()).collect();
    eprintln!("  总文件数: {}", zip_names.len());

    for (index, zip_path) in zip_names.iter().take(100).enumerate() {
        eprintln!("  {}: {}", index + 1, zip_path);
    }

    if zip_names.len() > 100 {
        eprintln!("  ... (还有 {} 个文件)", zip_names.len() - 100);
    }

    // 查找包含 'mipmap' 或 'drawable' 且以 .png 结尾的文件
    eprintln!("\n🎨 所有 PNG 图片文件:");
    let mut png_files = Vec::new();
    for zip_path in &zip_names {
        if zip_path.to_lowercase().ends_with(".png") {
            png_files.push(zip_path.clone());
        }
    }

    if png_files.is_empty() {
        eprintln!("  ⚠️  未找到任何 PNG 文件");
    } else {
        for (index, png_file) in png_files.iter().enumerate() {
            eprintln!("  {}: {}", index + 1, png_file);
        }
    }

    // 首先尝试从所有 PNG 文件中查找 ic_launcher 开头的图标
    eprintln!("\n🔍 在所有 PNG 文件中查找 ic_launcher 开头的图标:");
    let mut launcher_icons: Vec<String> = Vec::new();

    for png_file in &png_files {
        // 提取文件名（不含路径）
        let file_name = png_file.split('/').next_back().unwrap_or("");
        let file_name = file_name.split('\\').next_back().unwrap_or(file_name);

        // 检查文件名是否以 ic_launcher 开头（不区分大小写）
        if file_name.to_lowercase().starts_with("ic_launcher") {
            eprintln!("  ✅ 找到: {}", png_file);
            launcher_icons.push(png_file.clone());
        }
    }

    if !launcher_icons.is_empty() {
        eprintln!(
            "\n  📝 找到 {} 个 ic_launcher 图标，尝试读取",
            launcher_icons.len()
        );

        // 按路径长度排序，优先选择路径较短的（通常是高分辨率）
        launcher_icons.sort_by_key(|a| a.len());

        // 尝试读取第一个图标
        for icon_path in &launcher_icons {
            eprintln!("  📖 尝试读取: {}", icon_path);

            match archive.by_name(icon_path) {
                Ok(mut icon_file) => {
                    let mut icon_data = Vec::new();
                    match icon_file.read_to_end(&mut icon_data) {
                        Ok(size) => {
                            eprintln!("  ✅ 成功读取图标: {} (大小: {} bytes)", icon_path, size);
                            let base64_icon = BASE64.encode(&icon_data);
                            eprintln!("  🎯 图标 Base64 编码完成，长度: {}", base64_icon.len());
                            return Some(format!("data:image/png;base64,{}", base64_icon));
                        }
                        Err(e) => {
                            eprintln!("  ❌ 读取文件内容失败: {}", e);
                            continue;
                        }
                    }
                }
                Err(e) => {
                    eprintln!("  ❌ 无法打开文件: {}", e);
                    continue;
                }
            }
        }
    }

    // 如果没找到 ic_launcher，回退到原来的 DPI 目录查找方式
    eprintln!("\n🔍 回退到 DPI 目录查找方式...");

    // DPI 目录列表（从高到低分辨率）
    const DPI_DIRS: &[&str] = &[
        "mipmap-xxxhdpi", // 512dpi - 最高分辨率
        "drawable-xxxhdpi",
        "mipmap-xxhdpi", // 480dpi
        "drawable-xxhdpi",
        "mipmap-xhdpi", // 320dpi
        "drawable-xhdpi",
        "mipmap-hdpi", // 240dpi
        "drawable-hdpi",
        "mipmap-mdpi", // 160dpi
        "drawable-mdpi",
        "mipmap-ldpi", // 120dpi
        "drawable-ldpi",
        "mipmap", // 默认
        "drawable",
    ];

    // 按分辨率从高到低依次查找
    for dpi_dir in DPI_DIRS {
        eprintln!("\n🔎 检查目录: {}", dpi_dir);

        // 查找当前 DPI 目录下所有以 ic_launcher 开头的 PNG 文件
        let mut icons_in_this_dpi: Vec<String> = Vec::new();

        for zip_path in &zip_names {
            let lower_path = zip_path.to_lowercase();

            // 详细的路径匹配调试
            let path_pattern1 = format!("/{}/", dpi_dir);
            let path_pattern2 = format!("{}/", dpi_dir);
            let path_pattern3 = format!("\\{}\\", dpi_dir);
            let path_pattern4 = format!("{}\\", dpi_dir);

            let match1 = zip_path.contains(&path_pattern1);
            let match2 = zip_path.starts_with(&path_pattern2);
            let match3 = zip_path.contains(&path_pattern3);
            let match4 = zip_path.starts_with(&path_pattern4);
            let has_dpi_dir = match1 || match2 || match3 || match4;

            // 如果路径包含 DPI 目录，输出详细信息
            if zip_path.contains(dpi_dir) {
                eprintln!("  📌 检查文件: {}", zip_path);
                eprintln!("     - 包含 '{}': {}", dpi_dir, zip_path.contains(dpi_dir));
                eprintln!("     - 匹配模式1 '{}': {}", path_pattern1, match1);
                eprintln!("     - 匹配模式2 '{}': {}", path_pattern2, match2);
                eprintln!("     - 匹配模式3 '{}': {}", path_pattern3, match3);
                eprintln!("     - 匹配模式4 '{}': {}", path_pattern4, match4);
                eprintln!("     - is PNG: {}", lower_path.ends_with(".png"));
            }

            if !has_dpi_dir {
                continue;
            }

            // 检查是否是 PNG 文件
            if !lower_path.ends_with(".png") {
                continue;
            }

            // 提取文件名（不含路径，处理 / 和 \ 两种分隔符）
            let file_name = zip_path.split('/').next_back().unwrap_or("");
            let file_name = file_name.split('\\').next_back().unwrap_or(file_name);

            eprintln!("     - 文件名: '{}'", file_name);
            eprintln!(
                "     - 以 ic_launcher 开头: {}",
                file_name.to_lowercase().starts_with("ic_launcher")
            );

            // 检查文件名是否以 ic_launcher 开头（不区分大小写）
            if file_name.to_lowercase().starts_with("ic_launcher") {
                eprintln!("  ✅ 找到候选图标: {}", zip_path);
                icons_in_this_dpi.push(zip_path.clone());
            }
        }

        // 如果当前 DPI 目录找到了图标，按文件名排序优先返回 ic_launcher.png
        if !icons_in_this_dpi.is_empty() {
            eprintln!(
                "\n  📝 在 {} 目录找到 {} 个候选图标",
                dpi_dir,
                icons_in_this_dpi.len()
            );

            // 优先选择 ic_launcher.png，然后是 ic_launcher_round.png，最后是其他变体
            icons_in_this_dpi.sort_by(|a, b| {
                let a_lower = a.to_lowercase();
                let b_lower = b.to_lowercase();

                // ic_launcher.png 优先级最高
                if a_lower.ends_with("ic_launcher.png") && !b_lower.ends_with("ic_launcher.png") {
                    return std::cmp::Ordering::Less;
                }
                if !a_lower.ends_with("ic_launcher.png") && b_lower.ends_with("ic_launcher.png") {
                    return std::cmp::Ordering::Greater;
                }

                // ic_launcher_round.png 次优先
                if a_lower.ends_with("ic_launcher_round.png")
                    && !b_lower.ends_with("ic_launcher_round.png")
                {
                    return std::cmp::Ordering::Less;
                }
                if !a_lower.ends_with("ic_launcher_round.png")
                    && b_lower.ends_with("ic_launcher_round.png")
                {
                    return std::cmp::Ordering::Greater;
                }

                // 其他情况按字母顺序
                a.cmp(b)
            });

            // 尝试读取优先级最高的图标
            for zip_path in &icons_in_this_dpi {
                eprintln!("  📖 尝试读取: {}", zip_path);

                match archive.by_name(zip_path) {
                    Ok(mut icon_file) => {
                        let mut icon_data = Vec::new();
                        match icon_file.read_to_end(&mut icon_data) {
                            Ok(size) => {
                                eprintln!("  ✅ 成功读取图标: {} (大小: {} bytes)", zip_path, size);
                                let base64_icon = BASE64.encode(&icon_data);
                                eprintln!("  🎯 图标 Base64 编码完成，长度: {}", base64_icon.len());
                                return Some(format!("data:image/png;base64,{}", base64_icon));
                            }
                            Err(e) => {
                                eprintln!("  ❌ 读取文件内容失败: {}", e);
                                continue;
                            }
                        }
                    }
                    Err(e) => {
                        eprintln!("  ❌ 无法打开文件: {}", e);
                        continue;
                    }
                }
            }
        }
    }

    eprintln!("\n❌ 未找到任何 ic_launcher 开头的 PNG 图标");
    None
}

// ==================== 图片处理功能 ====================

/// 调整图片尺寸
#[tauri::command]
async fn resize_image(
    image_base64: String,
    target_width: u32,
    target_height: u32,
    mode: String,
    output_format: String,
    quality: u8,
) -> Result<String, String> {
    images::resize(
        &image_base64,
        target_width,
        target_height,
        &mode,
        &output_format,
        quality,
    )
    .map_err(|e| with_error_code("IMAGE_RESIZE", e))
}

/// 为图片添加圆角
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn add_image_radius(
    image_base64: String,
    radius: u32,
    radius_percent: Option<u32>,
    circle: Option<bool>,
    background: Option<String>,
    output_format: String,
    quality: Option<u8>,
) -> Result<String, String> {
    images::radius(
        &image_base64,
        radius,
        radius_percent,
        circle,
        background,
        &output_format,
        quality.unwrap_or(90),
    )
    .map_err(|e| with_error_code("IMAGE_RADIUS", e))
}

/// 生成 iOS / Android / 商店图标包并写入目录
#[tauri::command]
async fn generate_icon_pack(
    image_base64: String,
    output_dir: String,
    background: String,
    platforms: Vec<String>,
) -> Result<images::IconPackResult, String> {
    tokio::task::spawn_blocking(move || {
        images::generate_icon_pack(&image_base64, &output_dir, &background, &platforms)
    })
    .await
    .map_err(|e| format!("ICON_PACK: 图标生成任务失败: {e}"))?
    .map_err(|e| with_error_code("ICON_PACK", e))
}

/// 写入文件到指定路径
#[tauri::command]
async fn write_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    use tokio::fs::File;
    use tokio::io::AsyncWriteExt;

    let mut file = File::create(&path)
        .await
        .map_err(|e| format!("FILE_WRITE: 无法创建文件: {e}"))?;

    file.write_all(&contents)
        .await
        .map_err(|e| format!("FILE_WRITE: 写入文件失败: {e}"))?;

    file.flush()
        .await
        .map_err(|e| format!("FILE_WRITE: 刷新文件失败: {e}"))?;

    Ok(())
}

// ==================== 工具生成器功能 ====================

/// 生成 UUID
#[tauri::command]
fn generate_uuids(
    count: u32,
    version: String,
    uppercase: bool,
    with_hyphens: bool,
) -> Result<Vec<String>, String> {
    let mut uuids = Vec::new();

    for _ in 0..count {
        let uuid = match version.as_str() {
            "v4" => Uuid::new_v4(),
            "v7" => Uuid::now_v7(),
            _ => return Err(format!("UUID_GENERATE: 不支持的 UUID 版本: {version}")),
        };

        let mut uuid_string = uuid.to_string();

        if !with_hyphens {
            uuid_string = uuid_string.replace("-", "");
        }

        if uppercase {
            uuid_string = uuid_string.to_uppercase();
        }

        uuids.push(uuid_string);
    }

    Ok(uuids)
}

#[derive(Debug, Deserialize)]
pub struct PasswordOptions {
    pub length: u32,
    pub uppercase: bool,
    pub lowercase: bool,
    pub numbers: bool,
    pub symbols: bool,
    #[serde(alias = "excludeAmbiguous")]
    pub exclude_ambiguous: bool,
}

/// 生成密码
#[tauri::command]
fn generate_passwords(options: PasswordOptions, count: u32) -> Result<Vec<String>, String> {
    if !(4..=128).contains(&options.length) {
        return Err("PASSWORD_LENGTH: 密码长度必须为 4–128 个字符".to_string());
    }
    if !(1..=100).contains(&count) {
        return Err("PASSWORD_COUNT: 每次生成数量必须为 1–100".to_string());
    }

    const UPPERCASE: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const LOWERCASE: &str = "abcdefghijklmnopqrstuvwxyz";
    const NUMBERS: &str = "0123456789";
    const SYMBOLS: &str = "!@#$%^&*()_+-=[]{}|;:,.<>?";
    const AMBIGUOUS: &str = "0OIl1";

    let filter = |chars: &str| {
        if options.exclude_ambiguous {
            chars.replace(|c| AMBIGUOUS.contains(c), "")
        } else {
            chars.to_string()
        }
    };

    let uppercase_chars = filter(UPPERCASE);
    let lowercase_chars = filter(LOWERCASE);
    let number_chars = filter(NUMBERS);
    let symbol_chars = filter(SYMBOLS);

    let mut sets: Vec<&str> = Vec::new();
    if options.uppercase && !uppercase_chars.is_empty() {
        sets.push(&uppercase_chars);
    }
    if options.lowercase && !lowercase_chars.is_empty() {
        sets.push(&lowercase_chars);
    }
    if options.numbers && !number_chars.is_empty() {
        sets.push(&number_chars);
    }
    if options.symbols && !symbol_chars.is_empty() {
        sets.push(&symbol_chars);
    }

    if sets.is_empty() {
        return Err("PASSWORD_CLASSES: 请至少选择一种字符类型".to_string());
    }
    if (options.length as usize) < sets.len() {
        return Err("PASSWORD_CLASSES: 所选字符类型数量不能超过密码长度".to_string());
    }

    let charset: String = sets.concat();
    let charset_chars: Vec<char> = charset.chars().collect();
    let mut rng = rand::rngs::OsRng;
    let mut passwords = Vec::with_capacity(count as usize);

    for _ in 0..count {
        let mut password_chars = Vec::with_capacity(options.length as usize);

        // 每种选中的字符集合至少出现一次，避免“选中但未生成”。
        for set in &sets {
            let chars: Vec<char> = set.chars().collect();
            password_chars.push(chars[rng.gen_range(0..chars.len())]);
        }

        while password_chars.len() < options.length as usize {
            password_chars.push(charset_chars[rng.gen_range(0..charset_chars.len())]);
        }

        // Fisher–Yates：每个元素概率均等，不再重复/遗漏。
        for i in (1..password_chars.len()).rev() {
            let j = rng.gen_range(0..=i);
            password_chars.swap(i, j);
        }

        passwords.push(password_chars.into_iter().collect());
    }

    Ok(passwords)
}

#[cfg(test)]
mod generator_tests {
    use super::*;

    fn options(length: u32) -> PasswordOptions {
        PasswordOptions {
            length,
            uppercase: true,
            lowercase: true,
            numbers: true,
            symbols: true,
            exclude_ambiguous: false,
        }
    }

    #[test]
    fn uuid_v4_and_v7_report_the_requested_version() {
        let v4 = generate_uuids(1, "v4".to_string(), false, true).unwrap();
        assert_eq!(Uuid::parse_str(&v4[0]).unwrap().get_version_num(), 4);

        let v7 = generate_uuids(5, "v7".to_string(), false, true).unwrap();
        for value in &v7 {
            assert_eq!(Uuid::parse_str(value).unwrap().get_version_num(), 7);
        }
    }

    #[test]
    fn passwords_have_exact_length_and_all_selected_classes() {
        for _ in 0..200 {
            let password = generate_passwords(options(16), 1).unwrap().remove(0);
            assert_eq!(password.chars().count(), 16);
            assert!(password.chars().any(|c| c.is_ascii_uppercase()));
            assert!(password.chars().any(|c| c.is_ascii_lowercase()));
            assert!(password.chars().any(|c| c.is_ascii_digit()));
            assert!(password.chars().any(|c| !c.is_ascii_alphanumeric()));
        }
    }

    #[test]
    fn exclude_ambiguous_removes_confusable_characters() {
        for _ in 0..100 {
            let password = generate_passwords(
                PasswordOptions {
                    exclude_ambiguous: true,
                    ..options(32)
                },
                1,
            )
            .unwrap()
            .remove(0);
            assert!(!password.chars().any(|c| "0OIl1".contains(c)));
        }
    }

    #[test]
    fn rejects_length_smaller_than_selected_classes() {
        let error = generate_passwords(options(3), 1).unwrap_err();
        assert!(error.contains("PASSWORD_LENGTH") || error.contains("PASSWORD_CLASSES"));
    }
}

// ==================== APK 签名验证功能 ====================

#[derive(Debug, Serialize, Deserialize)]
pub struct ApkSignatureResult {
    pub file_name: String,
    pub file_size: String,
    pub verified: bool,
    pub schemes: Vec<apk::signature::SchemeInfo>,
    pub certificates: Vec<apk::signature::CertificateInfo>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
}

/// 验证 APK 签名（v1/v2/v3/v3.1），v4 仅检测 .idsig。
#[tauri::command]
async fn verify_apk_signature(apk_path: String) -> Result<ApkSignatureResult, String> {
    let path = PathBuf::from(&apk_path);
    if !path.is_file() {
        return Err("FILE_NOT_FOUND: 文件不存在".to_string());
    }
    if path.extension().and_then(|e| e.to_str()) != Some("apk") {
        return Err("SIGNATURE_INVALID: 不是有效的 APK 文件".to_string());
    }

    let metadata = std::fs::metadata(&path).map_err(|e| format!("FILE_IO: {e}"))?;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown.apk")
        .to_string();
    let file_size = format_file_size(metadata.len());

    let report = tokio::task::spawn_blocking(move || apk::signature::verify(&path))
        .await
        .map_err(|e| format!("SIGNATURE_TASK: {e}"))?
        .map_err(|e| with_error_code("SIGNATURE_VERIFY", e))?;

    Ok(ApkSignatureResult {
        file_name,
        file_size,
        verified: report.verified,
        schemes: report.schemes,
        certificates: report.certificates,
        warnings: report.warnings,
        errors: report.errors,
    })
}

// ========== 认证相关命令 ==========

use std::collections::HashMap;
use tauri::State;

// 简单的内存存储 (生产环境应使用数据库或加密存储)
type Store = Mutex<HashMap<String, String>>;

#[tauri::command]
async fn set_store(key: String, value: String, store: State<'_, Store>) -> Result<(), String> {
    let mut store = store.lock().map_err(|e| format!("存储锁定失败: {}", e))?;
    store.insert(key, value);
    Ok(())
}

#[tauri::command]
async fn get_store(key: String, store: State<'_, Store>) -> Result<String, String> {
    let store = store.lock().map_err(|e| format!("存储锁定失败: {}", e))?;
    store
        .get(&key)
        .cloned()
        .ok_or_else(|| "STORE_KEY_NOT_FOUND: 键不存在".to_string())
}

#[tauri::command]
async fn delete_store(key: String, store: State<'_, Store>) -> Result<(), String> {
    let mut store = store.lock().map_err(|e| format!("存储锁定失败: {}", e))?;
    store.remove(&key);
    Ok(())
}

#[tauri::command]
async fn clear_store(store: State<'_, Store>) -> Result<(), String> {
    let mut store = store.lock().map_err(|e| format!("存储锁定失败: {}", e))?;
    store.clear();
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 初始化存储
    let store: Store = Mutex::new(HashMap::new());

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(store)
        .manage(HashCancellation::default())
        .invoke_handler(tauri::generate_handler![
            greet,
            get_file_info,
            cancel_hash,
            parse_android_package,
            resize_image,
            add_image_radius,
            generate_icon_pack,
            write_file,
            generate_uuids,
            generate_passwords,
            verify_apk_signature,
            set_store,
            get_store,
            delete_store,
            clear_store,
            load_settings,
            save_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod hash_tests {
    use super::*;

    fn write_temp_file(contents: &[u8]) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "release-assistant-hash-{}-{}.txt",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::write(&path, contents).unwrap();
        path
    }

    #[test]
    fn hashes_known_content() {
        let path = write_temp_file(b"abc");
        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        let info = hash_file_info(path.to_str().unwrap(), "", &cancelled, |_, _| {}).unwrap();
        assert_eq!(info.md5, "900150983cd24fb0d6963f7d28e17f72");
        assert_eq!(info.sha1, "a9993e364706816aba3e25717850c26c9cd0d89d");
        assert_eq!(
            info.sha256,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(info.file_size, 3);
        std::fs::remove_file(path).ok();
    }

    #[test]
    #[ignore = "100MB performance benchmark; run with --release"]
    fn hashes_100mb_under_5s() {
        let path = std::env::temp_dir().join(format!(
            "release-assistant-hash-100mb-{}.bin",
            std::process::id()
        ));
        {
            use std::io::Write;
            let mut file = std::fs::File::create(&path).unwrap();
            let chunk = vec![0u8; 8 * 1024 * 1024];
            for _ in 0..13 {
                file.write_all(&chunk).unwrap();
            }
        }
        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        let started = std::time::Instant::now();
        let info = hash_file_info(path.to_str().unwrap(), "", &cancelled, |_, _| {}).unwrap();
        let elapsed = started.elapsed();
        eprintln!("100MB hash took {:?}", elapsed);
        assert_eq!(info.file_size, 13 * 8 * 1024 * 1024);
        assert!(elapsed.as_secs_f64() < 5.0, "hash too slow: {elapsed:?}");
        std::fs::remove_file(path).ok();
    }

    #[test]
    #[ignore = "1GB performance/cancel check; run with --release"]
    fn hashes_1gb_and_cancels_midflight() {
        let path = std::env::temp_dir().join(format!(
            "release-assistant-hash-1gb-{}.bin",
            std::process::id()
        ));
        std::fs::File::create(&path)
            .unwrap()
            .set_len(1024 * 1024 * 1024)
            .unwrap();
        let path_string = path.to_str().unwrap().to_string();

        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        let started = std::time::Instant::now();
        let info = hash_file_info(&path_string, "", &cancelled, |_, _| {}).unwrap();
        let elapsed = started.elapsed();
        eprintln!("1GB hash took {:?}", elapsed);
        assert_eq!(info.file_size, 1024 * 1024 * 1024);
        // sha256 of 1 GiB of zero bytes, cross-checked with `shasum -a 256`.
        assert_eq!(
            info.sha256,
            "49bc20df15e412a64472421e13fe86ff1c5165e18b2afccf160d4dc19fe68a14"
        );
        assert!(elapsed.as_secs_f64() < 20.0, "hash too slow: {elapsed:?}");

        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        let worker_cancelled = cancelled.clone();
        let worker_path = path_string.clone();
        let worker = std::thread::spawn(move || {
            hash_file_info(
                &worker_path,
                "cancel-1",
                &worker_cancelled,
                |processed, _| {
                    if processed >= 64 * 1024 * 1024 {
                        cancelled.lock().unwrap().insert("cancel-1".to_string());
                    }
                },
            )
        });
        let error = worker.join().unwrap().unwrap_err();
        assert!(error.contains("HASH_CANCELLED"), "{error}");
        std::fs::remove_file(path).ok();
    }

    #[test]
    fn handles_unicode_space_and_long_paths() {
        let base = std::env::temp_dir().join(format!(
            "release assistant 测试 {} 带空格",
            std::process::id()
        ));
        let nested = base
            .join("层级一")
            .join("层级二")
            .join("层级三")
            .join("a".repeat(96));
        std::fs::create_dir_all(&nested).unwrap();
        let path = nested.join("中文 文件名 with spaces.bin");
        std::fs::write(&path, b"path-handling").unwrap();

        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        let info = hash_file_info(path.to_str().unwrap(), "", &cancelled, |_, _| {}).unwrap();
        assert_eq!(info.file_name, "中文 文件名 with spaces.bin");
        assert_eq!(info.file_size, 13);
        assert!(path.to_string_lossy().len() > 200);
        std::fs::remove_dir_all(&base).ok();
    }

    #[test]
    fn honours_cancellation() {
        let path = write_temp_file(&vec![0u8; 1024 * 1024]);
        let cancelled = Arc::new(Mutex::new(HashSet::new()));
        cancelled.lock().unwrap().insert("req-1".to_string());
        let error =
            hash_file_info(path.to_str().unwrap(), "req-1", &cancelled, |_, _| {}).unwrap_err();
        assert!(error.contains("HASH_CANCELLED"));
        std::fs::remove_file(path).ok();
    }
}
