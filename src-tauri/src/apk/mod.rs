pub mod container;
pub mod manifest;
pub mod resources;
pub mod signature;

use std::path::Path;

const MAX_MANIFEST_SIZE: u64 = 32 * 1024 * 1024;

/// Parses a single APK (not XAPK/AAB) using only safe in-memory reads.
pub fn parse_apk(path: &Path) -> Result<manifest::ManifestInfo, String> {
    let mut archive = container::open(path)?;
    container::validate(&mut archive)?;
    let data = container::read_entry(&mut archive, "AndroidManifest.xml", MAX_MANIFEST_SIZE)?;
    manifest::parse(&data)
}
