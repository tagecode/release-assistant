use std::fs::File;
use std::io::Read;
use std::path::Path;
use zip::ZipArchive;

const MAX_ENTRIES: usize = 100_000;
const MAX_ENTRY_UNCOMPRESSED: u64 = 1024 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED: u64 = 4 * 1024 * 1024 * 1024;
const MAX_COMPRESSION_RATIO: u64 = 1_000;

/// Opens an APK/XAPK ZIP without extracting anything to disk.
pub fn open(path: &Path) -> Result<ZipArchive<File>, String> {
    let file = File::open(path).map_err(|e| format!("APK_OPEN: 无法打开文件: {e}"))?;
    ZipArchive::new(file).map_err(|e| format!("APK_NOT_ZIP: 文件不是有效的 ZIP/APK: {e}"))
}

/// Rejects zip bombs, path traversal, and pathological entry layouts.
pub fn validate(archive: &mut ZipArchive<File>) -> Result<(), String> {
    if archive.len() > MAX_ENTRIES {
        return Err(format!(
            "APK_SECURITY: ZIP 条目过多（{} > {}）",
            archive.len(),
            MAX_ENTRIES
        ));
    }

    let mut total_uncompressed: u64 = 0;
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|e| format!("APK_SECURITY: 无法读取 ZIP 条目 {index}: {e}"))?;
        let name = entry.name().to_string();
        validate_entry_name(&name)?;

        if entry.size() > MAX_ENTRY_UNCOMPRESSED {
            return Err(format!(
                "APK_SECURITY: 条目 {} 解压后过大（{} bytes）",
                name,
                entry.size()
            ));
        }
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > MAX_TOTAL_UNCOMPRESSED {
            return Err("APK_SECURITY: ZIP 解压总量超过 4 GiB".to_string());
        }

        if entry.compressed_size() == 0 {
            if entry.size() > 0 {
                return Err(format!("APK_SECURITY: 条目 {} 的压缩比异常", name));
            }
        } else {
            let ratio = entry.size() / entry.compressed_size();
            if ratio > MAX_COMPRESSION_RATIO {
                return Err(format!(
                    "APK_SECURITY: 条目 {} 压缩比异常（{}:1）",
                    name, ratio
                ));
            }
        }
    }

    Ok(())
}

fn validate_entry_name(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("APK_SECURITY: ZIP 中存在空文件名".to_string());
    }
    if name.starts_with('/') || name.starts_with('\\') {
        return Err(format!("APK_SECURITY: 条目使用绝对路径: {name}"));
    }
    if name.contains('\0') {
        return Err("APK_SECURITY: 条目包含 NUL 字符".to_string());
    }
    if name.len() > 1 && name.as_bytes()[1] == b':' {
        return Err(format!("APK_SECURITY: 条目包含盘符: {name}"));
    }
    for segment in name.split(['/', '\\']) {
        if segment == ".." {
            return Err(format!("APK_SECURITY: 条目包含路径穿越: {name}"));
        }
    }
    Ok(())
}

/// Reads one entry with an uncompressed-size cap. No files are written to disk.
pub fn read_entry(
    archive: &mut ZipArchive<File>,
    name: &str,
    max_size: u64,
) -> Result<Vec<u8>, String> {
    let entry = archive
        .by_name(name)
        .map_err(|_| format!("APK_ENTRY_MISSING: 缺少 {name}"))?;
    if entry.size() > max_size {
        return Err(format!(
            "APK_SECURITY: 条目 {name} 超过读取上限（{} > {} bytes）",
            entry.size(),
            max_size
        ));
    }

    let mut data = Vec::with_capacity(entry.size() as usize);
    entry
        .take(max_size + 1)
        .read_to_end(&mut data)
        .map_err(|e| format!("APK_ENTRY_READ: 读取 {name} 失败: {e}"))?;
    if data.len() as u64 > max_size {
        return Err(format!("APK_SECURITY: 条目 {name} 超过读取上限"));
    }
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn temp_zip(name: &str) -> std::path::PathBuf {
        let path = std::env::temp_dir().join(format!(
            "release-assistant-{name}-{}-{}.zip",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        path
    }

    fn write_zip(path: &Path, entry_name: &str) {
        let file = File::create(path).unwrap();
        let mut writer = zip::ZipWriter::new(file);
        writer
            .start_file(entry_name, SimpleFileOptions::default())
            .unwrap();
        writer.write_all(b"manifest").unwrap();
        writer.finish().unwrap();
    }

    #[test]
    fn accepts_a_normal_entry() {
        let path = temp_zip("normal");
        write_zip(&path, "AndroidManifest.xml");
        let mut archive = open(&path).unwrap();
        assert!(validate(&mut archive).is_ok());
        assert_eq!(
            read_entry(&mut archive, "AndroidManifest.xml", 1024).unwrap(),
            b"manifest"
        );
        std::fs::remove_file(path).ok();
    }

    #[test]
    fn rejects_path_traversal() {
        let path = temp_zip("traversal");
        write_zip(&path, "../evil.txt");
        let mut archive = open(&path).unwrap();
        let error = validate(&mut archive).unwrap_err();
        assert!(error.contains("路径穿越"), "{error}");
        std::fs::remove_file(path).ok();
    }

    #[test]
    fn rejects_absolute_paths() {
        let path = temp_zip("absolute");
        write_zip(&path, "/etc/passwd");
        let mut archive = open(&path).unwrap();
        assert!(validate(&mut archive).unwrap_err().contains("绝对路径"));
        std::fs::remove_file(path).ok();
    }
}
