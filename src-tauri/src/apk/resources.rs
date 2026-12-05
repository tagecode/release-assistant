use std::path::Path;

use resand::defs::{ResTableRef, ResTypeValue};
use resand::res_value::ResValueType;
use resand::table::{ResTable, ResTableEntry, ResTableEntryValue};
use resand::xmltree::XMLTree;

use super::container;
use super::manifest::parse_resource_ref;

const MAX_ARSC_SIZE: u64 = 64 * 1024 * 1024;
const MAX_ICON_SIZE: u64 = 32 * 1024 * 1024;
const MAX_RESOLVE_DEPTH: usize = 8;

#[derive(Debug, Default)]
pub struct ResolvedResources {
    pub label: Option<String>,
    pub icon_path: Option<String>,
    pub icon_data: Option<Vec<u8>>,
}

/// Resolves `application@label` and `application@icon` through resources.arsc.
/// Missing/failed resolution is non-fatal: callers fall back to manifest values.
pub fn resolve(
    path: &Path,
    label_ref: Option<u32>,
    icon_ref: Option<u32>,
) -> Result<ResolvedResources, String> {
    let mut archive = container::open(path)?;
    container::validate(&mut archive)?;

    let arsc = match container::read_entry(&mut archive, "resources.arsc", MAX_ARSC_SIZE) {
        Ok(data) => data,
        Err(_) => return Ok(ResolvedResources::default()),
    };
    let table = ResTable::try_from(arsc.as_slice())
        .map_err(|e| format!("ARSC_PARSE: 解析 resources.arsc 失败: {e}"))?;

    let label = label_ref.and_then(|r| resolve_string(&table, r));
    let mut icon_path = icon_ref.and_then(|r| resolve_string(&table, r));
    let mut icon_data = None;

    if let Some(candidate) = icon_path.clone() {
        if candidate.to_ascii_lowercase().ends_with(".xml") {
            if let Some(foreground_ref) = adaptive_foreground(&mut archive, &candidate) {
                if let Some(foreground) = resolve_string(&table, foreground_ref) {
                    icon_path = Some(foreground);
                }
            }
        }
        if let Some(current) = &icon_path {
            if let Ok(data) = container::read_entry(&mut archive, current, MAX_ICON_SIZE) {
                if is_image(&data) {
                    icon_data = Some(data);
                } else {
                    // Adaptive/vector XML is not directly renderable; let the
                    // caller fall back to a raster launcher icon.
                    icon_path = None;
                }
            }
        }
    }

    Ok(ResolvedResources {
        label,
        icon_path,
        icon_data,
    })
}

fn is_image(data: &[u8]) -> bool {
    data.starts_with(b"\x89PNG\r\n\x1a\n")
        || (data.len() >= 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP")
        || data.starts_with(&[0xff, 0xd8, 0xff])
}

fn resolve_string(table: &ResTable, reference: u32) -> Option<String> {
    let mut current = reference;
    for _ in 0..MAX_RESOLVE_DEPTH {
        let entry = find_entry(table, current)?;
        match &entry.data {
            ResTableEntryValue::ResValue(value) => match value.data.data {
                ResValueType::String(string_ref) => {
                    return table.string_pool.resolve(string_ref).map(str::to_string);
                }
                ResValueType::Reference(next) => {
                    let next = u32::from(next);
                    if next == current {
                        return None;
                    }
                    current = next;
                }
                _ => return None,
            },
            ResTableEntryValue::Compact(value) => {
                if *value == 0 || *value == current {
                    return None;
                }
                current = *value;
            }
            ResTableEntryValue::Map(_) => return None,
        }
    }
    None
}

fn find_entry(table: &ResTable, reference: u32) -> Option<&ResTableEntry> {
    let reference = ResTableRef::new(reference);
    let package = table.packages.get_by_id(reference.package_index as u32)?;

    let mut best: Option<(&ResTableEntry, u32)> = None;
    for chunk in &package.chunks {
        let ResTypeValue::TableType(table_type) = &chunk.data else {
            continue;
        };
        if table_type.id != reference.type_index {
            continue;
        }
        let Some((_, Some(entry))) = table_type
            .entries
            .iter()
            .find(|(index, _)| *index == reference.entry_index as usize)
        else {
            continue;
        };

        let density = table_type
            .config
            .screen_type
            .map(|screen| (screen >> 16) & 0xffff)
            .unwrap_or(0);
        let score = if table_type.config.locale.is_none() {
            1_000_000 + density
        } else {
            density
        };
        if best
            .map(|(_, best_score)| score > best_score)
            .unwrap_or(true)
        {
            best = Some((entry, score));
        }
    }
    best.map(|(entry, _)| entry)
}

fn adaptive_foreground(
    archive: &mut zip::ZipArchive<std::fs::File>,
    xml_path: &str,
) -> Option<u32> {
    let data = container::read_entry(archive, xml_path, MAX_ICON_SIZE).ok()?;
    let tree = XMLTree::try_from(data.as_slice()).ok()?;

    let foreground = tree.root.find_element("foreground", &tree.string_pool);
    let candidates = foreground.into_iter().chain(std::iter::once(&tree.root));

    for node in candidates {
        for name in [
            "android:drawable",
            "drawable",
            "android:foreground",
            "foreground",
        ] {
            let Some(attr) = node.get_attribute(name, &tree.string_pool) else {
                continue;
            };
            if let ResValueType::Reference(reference) = attr.typed_value.data {
                return Some(u32::from(reference));
            }
            if let Some(raw) = attr.raw_value.resolve(&tree.string_pool) {
                if let Some(reference) = parse_resource_ref(raw) {
                    return Some(reference);
                }
            }
        }
    }
    None
}
