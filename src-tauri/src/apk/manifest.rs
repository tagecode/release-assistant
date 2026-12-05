use serde::{Deserialize, Serialize};
use std::io::Cursor;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PermissionGroup {
    pub level: String,
    pub permissions: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ManifestInfo {
    pub package_name: String,
    pub version_name: String,
    pub version_code: String,
    pub min_sdk_version: String,
    pub target_sdk_version: String,
    pub compile_sdk_version: String,
    pub app_label: Option<String>,
    pub app_label_ref: Option<u32>,
    pub app_icon_ref: Option<u32>,
    pub permissions: Vec<String>,
    pub permission_groups: Vec<PermissionGroup>,
    pub activities: Vec<String>,
    pub services: Vec<String>,
    pub receivers: Vec<String>,
    pub providers: Vec<String>,
}

/// Parses a binary AndroidManifest.xml. Resource references are kept as
/// references; resolving them belongs to the resource-table step (W3).
pub fn parse(data: &[u8]) -> Result<ManifestInfo, String> {
    let axml = rusty_axml::parse_from_reader(Cursor::new(data))
        .map_err(|e| format!("MANIFEST_PARSE: 解析 AndroidManifest.xml 失败: {e:?}"))?;

    let mut package_name = String::new();
    let mut version_name = String::new();
    let mut version_code = String::new();
    let mut compile_sdk_version = String::new();
    let mut min_sdk_version = String::new();
    let mut target_sdk_version = String::new();
    let mut app_label = None;
    let mut app_label_ref = None;
    let mut app_icon_ref = None;

    if let Some(node) = rusty_axml::find_nodes_by_type(&axml, "manifest")
        .first()
        .cloned()
    {
        let elem = node.borrow();
        package_name = get_attr(&elem, &["package"]).unwrap_or_default();
        version_name = get_attr(&elem, &["android:versionName", "versionName"]).unwrap_or_default();
        version_code = get_attr(&elem, &["android:versionCode", "versionCode"]).unwrap_or_default();
        compile_sdk_version = get_attr(&elem, &["android:compileSdkVersion", "compileSdkVersion"])
            .unwrap_or_default();
        if compile_sdk_version.is_empty() {
            compile_sdk_version = get_attr(
                &elem,
                &[
                    "android:compileSdkVersionCodename",
                    "compileSdkVersionCodename",
                ],
            )
            .unwrap_or_default();
        }
    }

    if let Some(node) = rusty_axml::find_nodes_by_type(&axml, "application")
        .first()
        .cloned()
    {
        let elem = node.borrow();
        if let Some(raw) = get_attr_raw(&elem, &["android:label", "label"]) {
            app_label = label_value(&raw);
            app_label_ref = parse_resource_ref(&raw);
        }
        if let Some(raw) = get_attr_raw(&elem, &["android:icon", "icon"]) {
            app_icon_ref = parse_resource_ref(&raw);
        }
    }

    if let Some(node) = rusty_axml::find_nodes_by_type(&axml, "uses-sdk")
        .first()
        .cloned()
    {
        let elem = node.borrow();
        min_sdk_version =
            get_attr(&elem, &["android:minSdkVersion", "minSdkVersion"]).unwrap_or_default();
        target_sdk_version =
            get_attr(&elem, &["android:targetSdkVersion", "targetSdkVersion"]).unwrap_or_default();
    }

    let mut permissions = Vec::new();
    for tag in ["uses-permission", "uses-permission-sdk-23"] {
        for node in rusty_axml::find_nodes_by_type(&axml, tag) {
            let element = node.borrow();
            if let Some(permission) = element.get_name() {
                if !permission.is_empty() && !permissions.contains(&permission.to_string()) {
                    permissions.push(permission.to_string());
                }
            }
        }
    }
    add_implied_permissions(&mut permissions);

    Ok(ManifestInfo {
        package_name,
        version_name,
        version_code,
        min_sdk_version,
        target_sdk_version,
        compile_sdk_version,
        app_label,
        app_label_ref,
        app_icon_ref,
        permission_groups: group_permissions(&permissions),
        permissions,
        activities: rusty_axml::get_activities_names(&axml),
        services: rusty_axml::get_services_names(&axml),
        receivers: rusty_axml::get_receivers_names(&axml),
        providers: rusty_axml::get_providers_names(&axml),
    })
}

fn get_attr_raw(elem: &rusty_axml::parser::XmlElement, names: &[&str]) -> Option<String> {
    for name in names {
        if let Some(value) = elem.get_attr(name) {
            if !value.trim().is_empty() {
                return Some(value.to_string());
            }
        }
    }
    None
}

pub(crate) fn parse_resource_ref(raw: &str) -> Option<u32> {
    if raw.contains("(type 0x01)") {
        let hex = raw.rsplit("0x").next()?.trim();
        return u32::from_str_radix(hex, 16).ok();
    }
    let cleaned = clean_attr_value(raw);
    if let Some(hex) = cleaned.strip_prefix("0x") {
        return u32::from_str_radix(hex, 16).ok();
    }
    if !cleaned.is_empty() && cleaned.chars().all(|c| c.is_ascii_digit()) {
        return cleaned.parse().ok();
    }
    None
}

fn get_attr(elem: &rusty_axml::parser::XmlElement, names: &[&str]) -> Option<String> {
    for name in names {
        if let Some(value) = elem.get_attr(name) {
            let cleaned = clean_attr_value(value);
            if !cleaned.is_empty() {
                return Some(cleaned);
            }
        }
    }
    None
}

/// rusty_axml exposes integers as `(type 0x10) 0x...`; convert those to decimal.
fn clean_attr_value(value: &str) -> String {
    if value.contains("(type 0x") && value.contains("0x") {
        if let Some(hex_start) = value.rfind("0x") {
            let hex_str = value[hex_start + 2..].trim();
            if let Ok(num) = u32::from_str_radix(hex_str, 16) {
                return num.to_string();
            }
        }
    }
    value.to_string()
}

fn label_value(raw: &str) -> Option<String> {
    let cleaned = clean_attr_value(raw);
    let is_resource_id = cleaned.len() == 10
        && cleaned.starts_with("0x")
        && cleaned[2..].chars().all(|c| c.is_ascii_hexdigit());

    if cleaned.is_empty()
        || cleaned.starts_with('@')
        || raw.contains("(type 0x01)")
        || is_resource_id
        || cleaned == "false"
    {
        None
    } else {
        Some(cleaned)
    }
}

/// Android grants READ_EXTERNAL_STORAGE implicitly when an app requests
/// WRITE_EXTERNAL_STORAGE. `aapt2 dump badging` reports it as an implied
/// permission, so keep the displayed set aligned with the platform.
fn add_implied_permissions(permissions: &mut Vec<String>) {
    const WRITE: &str = "android.permission.WRITE_EXTERNAL_STORAGE";
    const READ: &str = "android.permission.READ_EXTERNAL_STORAGE";
    if permissions.iter().any(|permission| permission == WRITE)
        && !permissions.iter().any(|permission| permission == READ)
    {
        permissions.push(READ.to_string());
    }
}

fn group_permissions(permissions: &[String]) -> Vec<PermissionGroup> {
    let mut dangerous = Vec::new();
    let mut special = Vec::new();
    let mut normal = Vec::new();

    for permission in permissions {
        match classify_permission(permission) {
            "dangerous" => dangerous.push(permission.clone()),
            "special" => special.push(permission.clone()),
            _ => normal.push(permission.clone()),
        }
    }

    [
        ("dangerous", dangerous),
        ("special", special),
        ("normal", normal),
    ]
    .into_iter()
    .filter(|(_, permissions)| !permissions.is_empty())
    .map(|(level, permissions)| PermissionGroup {
        level: level.to_string(),
        permissions,
    })
    .collect()
}

pub fn classify_permission(permission: &str) -> &'static str {
    const SPECIAL: &[&str] = &[
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.WRITE_SETTINGS",
        "android.permission.MANAGE_EXTERNAL_STORAGE",
        "android.permission.REQUEST_INSTALL_PACKAGES",
        "android.permission.PACKAGE_USAGE_STATS",
        "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
        "android.permission.SCHEDULE_EXACT_ALARM",
        "android.permission.USE_EXACT_ALARM",
    ];
    const DANGEROUS: &[&str] = &[
        "android.permission.READ_CALENDAR",
        "android.permission.WRITE_CALENDAR",
        "android.permission.CAMERA",
        "android.permission.READ_CONTACTS",
        "android.permission.WRITE_CONTACTS",
        "android.permission.GET_ACCOUNTS",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_BACKGROUND_LOCATION",
        "android.permission.RECORD_AUDIO",
        "android.permission.READ_PHONE_STATE",
        "android.permission.READ_PHONE_NUMBERS",
        "android.permission.CALL_PHONE",
        "android.permission.ANSWER_PHONE_CALLS",
        "android.permission.READ_CALL_LOG",
        "android.permission.WRITE_CALL_LOG",
        "android.permission.ADD_VOICEMAIL",
        "android.permission.USE_SIP",
        "android.permission.PROCESS_OUTGOING_CALLS",
        "android.permission.BODY_SENSORS",
        "android.permission.ACTIVITY_RECOGNITION",
        "android.permission.READ_SMS",
        "android.permission.SEND_SMS",
        "android.permission.RECEIVE_SMS",
        "android.permission.RECEIVE_MMS",
        "android.permission.RECEIVE_WAP_PUSH",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.ACCESS_MEDIA_LOCATION",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_MEDIA_VIDEO",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.BLUETOOTH_SCAN",
        "android.permission.BLUETOOTH_CONNECT",
        "android.permission.BLUETOOTH_ADVERTISE",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.NEARBY_WIFI_DEVICES",
        "android.permission.UWB_RANGING",
    ];

    if SPECIAL.contains(&permission) {
        "special"
    } else if DANGEROUS.contains(&permission) {
        "dangerous"
    } else {
        "normal"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_known_permissions() {
        assert_eq!(
            classify_permission("android.permission.CAMERA"),
            "dangerous"
        );
        assert_eq!(
            classify_permission("android.permission.SYSTEM_ALERT_WINDOW"),
            "special"
        );
        assert_eq!(classify_permission("android.permission.INTERNET"), "normal");
        assert_eq!(
            classify_permission("com.example.CUSTOM_PERMISSION"),
            "normal"
        );
    }

    #[test]
    fn groups_permissions_in_severity_order() {
        let groups = group_permissions(&[
            "android.permission.INTERNET".to_string(),
            "android.permission.CAMERA".to_string(),
            "android.permission.SYSTEM_ALERT_WINDOW".to_string(),
        ]);
        assert_eq!(groups[0].level, "dangerous");
        assert_eq!(groups[1].level, "special");
        assert_eq!(groups[2].level, "normal");
        assert_eq!(groups[2].permissions, vec!["android.permission.INTERNET"]);
    }

    #[test]
    fn adds_implied_storage_permission() {
        let mut permissions = vec!["android.permission.WRITE_EXTERNAL_STORAGE".to_string()];
        add_implied_permissions(&mut permissions);
        assert!(permissions.contains(&"android.permission.READ_EXTERNAL_STORAGE".to_string()));

        let mut read_only = vec!["android.permission.READ_EXTERNAL_STORAGE".to_string()];
        add_implied_permissions(&mut read_only);
        assert_eq!(read_only.len(), 1);
    }

    #[test]
    fn rejects_resource_references_as_literal_labels() {
        assert_eq!(label_value("@string/app_name"), None);
        assert_eq!(label_value("(type 0x01) 0x7f0f0001"), None);
        assert_eq!(label_value("0x7f110120"), None);
        assert_eq!(
            label_value("Release Assistant"),
            Some("Release Assistant".to_string())
        );
    }

    #[test]
    fn parses_resource_ids_but_keeps_literal_labels_separate() {
        assert_eq!(
            parse_resource_ref("(type 0x01) 0x7f0f0001"),
            Some(0x7f0f0001)
        );
        assert_eq!(parse_resource_ref("0x7f110120"), Some(0x7f110120));
        assert_eq!(parse_resource_ref("2131623969"), Some(2131623969));
        assert_eq!(parse_resource_ref("@string/app_name"), None);
        assert_eq!(parse_resource_ref("Release Assistant"), None);
    }
}
