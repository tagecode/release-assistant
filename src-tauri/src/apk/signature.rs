use std::collections::HashSet;
use std::path::Path;
use std::time::SystemTime;

use apksig::apk_verifier::Builder;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use x509_cert::der::Decode;
use x509_cert::Certificate;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SchemeInfo {
    pub version: String,
    pub present: bool,
    pub verified: bool,
    pub details: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CertificateInfo {
    pub subject: String,
    pub issuer: String,
    pub valid_from: String,
    pub valid_to: String,
    pub signature_algorithm: String,
    pub sha1: String,
    pub sha256: String,
    pub is_debug: bool,
    pub expired: bool,
    pub not_yet_valid: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SignatureReport {
    pub verified: bool,
    pub schemes: Vec<SchemeInfo>,
    pub certificates: Vec<CertificateInfo>,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
}

pub fn verify(path: &Path) -> Result<SignatureReport, String> {
    let result = Builder::from_file(path)
        .build()
        .verify()
        .map_err(|e| format!("SIGNATURE_INVALID: 无法验证 APK 签名: {e}"))?;

    let idsig = path.with_extension(format!(
        "{}idsig",
        path.extension()
            .and_then(|e| e.to_str())
            .map(|e| format!("{e}."))
            .unwrap_or_default()
    ));

    let schemes = vec![
        SchemeInfo {
            version: "v1".into(),
            present: result.is_verified_using_v1_scheme()
                || !result.get_v1_scheme_signers().is_empty(),
            verified: result.is_verified_using_v1_scheme(),
            details: if result.is_verified_using_v1_scheme() {
                Some("JAR 签名已通过校验".into())
            } else if !result.get_v1_scheme_signers().is_empty() {
                Some("存在 JAR 签名文件，但校验未通过".into())
            } else {
                Some("未找到 JAR 签名".into())
            },
        },
        SchemeInfo {
            version: "v2".into(),
            present: result.is_verified_using_v2_scheme()
                || !result.get_v2_scheme_signers().is_empty(),
            verified: result.is_verified_using_v2_scheme(),
            details: if result.is_verified_using_v2_scheme() {
                Some("APK Signing Block v2 已通过校验".into())
            } else if !result.get_v2_scheme_signers().is_empty() {
                Some("存在 v2 签名块，但校验未通过".into())
            } else {
                Some("未找到 v2 签名".into())
            },
        },
        SchemeInfo {
            version: "v3".into(),
            present: result.is_verified_using_v3_scheme()
                || !result.get_v3_scheme_signers().is_empty(),
            verified: result.is_verified_using_v3_scheme(),
            details: if result.is_verified_using_v3_scheme() {
                Some("APK Signing Block v3 已通过校验".into())
            } else if !result.get_v3_scheme_signers().is_empty() {
                Some("存在 v3 签名块，但校验未通过".into())
            } else {
                Some("未找到 v3 签名".into())
            },
        },
        SchemeInfo {
            version: "v3.1".into(),
            present: result.is_verified_using_v31_scheme()
                || !result.get_v31_scheme_signers().is_empty(),
            verified: result.is_verified_using_v31_scheme(),
            details: if result.is_verified_using_v31_scheme() {
                Some("APK Signing Block v3.1 已通过校验".into())
            } else if !result.get_v31_scheme_signers().is_empty() {
                Some("存在 v3.1 签名块，但校验未通过".into())
            } else {
                Some("未找到 v3.1 签名".into())
            },
        },
        SchemeInfo {
            version: "v4".into(),
            present: idsig.is_file(),
            verified: false,
            details: if idsig.is_file() {
                Some("检测到 .idsig 文件；v4 流式校验不在 MVP 范围".into())
            } else {
                Some("未找到 .idsig 文件".into())
            },
        },
    ];

    let mut warnings = Vec::new();
    let mut errors = Vec::new();
    for issue in result.get_warnings() {
        push_unique(&mut warnings, issue.to_text());
    }
    for issue in result.get_all_errors() {
        push_unique(&mut errors, issue.to_text());
    }

    let mut certificates = Vec::new();
    let mut seen = HashSet::new();
    for der in result.get_signer_certificates() {
        if !seen.insert(der.clone()) {
            continue;
        }
        match Certificate::from_der(der) {
            Ok(certificate) => {
                let tbs = &certificate.tbs_certificate;
                let now = SystemTime::now();
                let not_before = tbs.validity.not_before.to_system_time();
                let not_after = tbs.validity.not_after.to_system_time();
                certificates.push(CertificateInfo {
                    subject: tbs.subject.to_string(),
                    issuer: tbs.issuer.to_string(),
                    valid_from: tbs.validity.not_before.to_string(),
                    valid_to: tbs.validity.not_after.to_string(),
                    signature_algorithm: algorithm_name(
                        &certificate.signature_algorithm.oid.to_string(),
                    ),
                    sha1: hex::encode(Sha1::digest(der)),
                    sha256: hex::encode(Sha256::digest(der)),
                    is_debug: tbs.subject.to_string().contains("CN=Android Debug"),
                    expired: not_after < now,
                    not_yet_valid: not_before > now,
                });
            }
            Err(e) => warnings.push(format!("证书解析失败: {e}")),
        }
    }

    Ok(SignatureReport {
        verified: result.is_verified(),
        schemes,
        certificates,
        warnings,
        errors,
    })
}

fn push_unique(target: &mut Vec<String>, value: String) {
    if !value.is_empty() && !target.contains(&value) {
        target.push(value);
    }
}

fn algorithm_name(oid: &str) -> String {
    match oid {
        "1.2.840.113549.1.1.5" => "SHA1withRSA",
        "1.2.840.113549.1.1.11" => "SHA256withRSA",
        "1.2.840.113549.1.1.12" => "SHA384withRSA",
        "1.2.840.113549.1.1.13" => "SHA512withRSA",
        "1.2.840.10045.4.3.2" => "SHA256withECDSA",
        "1.2.840.10045.4.3.3" => "SHA384withECDSA",
        "1.2.840.10045.4.3.4" => "SHA512withECDSA",
        "1.3.101.112" => "Ed25519",
        "1.2.840.113549.1.1.1" => "RSA",
        "1.2.840.10045.2.1" => "EC",
        _ => oid,
    }
    .to_string()
}
