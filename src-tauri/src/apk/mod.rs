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

#[cfg(test)]
mod fixture_tests {
    use super::*;
    use std::path::PathBuf;

    fn fixture(name: &str) -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tests/fixtures/apk")
            .join(name)
    }

    #[test]
    fn parses_fixture_manifest_and_resources() {
        let info = parse_apk(&fixture("signed-v2.apk")).expect("fixture parses");
        assert_eq!(info.package_name, "com.example.fixture");
        assert_eq!(info.version_name, "1.2.3");
        assert_eq!(info.version_code, "7");
        assert_eq!(info.min_sdk_version, "24");
        assert_eq!(info.target_sdk_version, "36");
        assert_eq!(info.compile_sdk_version, "36");
        assert!(info.permissions.iter().any(|p| p.ends_with(".CAMERA")));
        assert!(info.permissions.iter().any(|p| p.ends_with(".INTERNET")));
        assert!(info
            .permissions
            .iter()
            .any(|p| p.ends_with(".SYSTEM_ALERT_WINDOW")));
        assert_eq!(
            info.permission_groups
                .iter()
                .map(|g| g.level.as_str())
                .collect::<Vec<_>>(),
            vec!["dangerous", "special", "normal"]
        );

        let resolved = resources::resolve(
            &fixture("signed-v2.apk"),
            info.app_label_ref,
            info.app_icon_ref,
        )
        .expect("resources parse");
        assert_eq!(resolved.label.as_deref(), Some("Fixture App"));
        assert!(resolved.icon_path.is_some());
        assert!(resolved.icon_data.is_some());
    }

    #[test]
    fn verifies_v2_and_v3_fixtures() {
        for (name, scheme) in [("signed-v2.apk", "v2"), ("signed-v3.apk", "v3")] {
            let report = signature::verify(&fixture(name)).expect("signature verifies");
            assert!(report.verified, "{name} should verify");
            assert!(
                report
                    .schemes
                    .iter()
                    .any(|s| s.version == scheme && s.verified),
                "{name} should verify using {scheme}"
            );
            assert_eq!(report.certificates.len(), 1);
            assert_eq!(report.certificates[0].sha256.len(), 64);
        }
    }

    #[test]
    fn flags_expired_certificate_without_rejecting_the_signature() {
        let report = signature::verify(&fixture("expired.apk")).expect("expired fixture verifies");
        assert!(
            report.verified,
            "APK signature itself is still cryptographically valid"
        );
        let certificate = report.certificates.first().expect("certificate present");
        assert!(
            certificate.expired,
            "certificate should be detected as expired"
        );
        assert!(!certificate.not_yet_valid);
    }

    #[test]
    fn rejects_unsigned_tampered_and_corrupted_fixtures() {
        for name in ["unsigned.apk", "tampered.apk"] {
            if let Ok(report) = signature::verify(&fixture(name)) {
                assert!(!report.verified, "{name} must not verify");
            }
        }
        assert!(signature::verify(&fixture("corrupted.apk")).is_err());
        assert!(parse_apk(&fixture("corrupted.apk")).is_err());
    }
}
