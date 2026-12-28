//! Build Bay's update channel is independent of library profiles and scripts.
//! Only the version, length and digest in a signed manifest select a portable ZIP.

use ed25519_dalek::{Signature, VerifyingKey};
use reqwest::{redirect::Policy, Client, Response, StatusCode, Url};
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    io::{self, BufWriter, Write},
    path::Path,
    time::{Duration, Instant},
};

const RELEASES: &str = "https://github.com/sudo-bcli/build-bay/releases";
const KEY: &str = include_str!("../update-key.hex");
pub const MANIFEST_LIMIT: usize = 8192;
pub const ZIP_LIMIT: u64 = 128 << 20;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Release {
    pub version: String,
    pub size: u64,
    sha256: String,
    signature: String,
}

fn lower_hex<const N: usize>(text: &str) -> Result<[u8; N], String> {
    if text.len() != 2 * N
        || !text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return Err("invalid".into());
    }
    let mut bytes = [0; N];
    for (i, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[2 * i..2 * i + 2], 16).map_err(|_| "invalid")?;
    }
    Ok(bytes)
}

fn stable(text: &str) -> Result<Version, String> {
    let v = Version::parse(text).map_err(|_| "invalid")?;
    if !v.pre.is_empty() || !v.build.is_empty() || v.to_string() != text {
        return Err("invalid".into());
    }
    Ok(v)
}

fn signed_release(
    bytes: &[u8],
    current: &str,
    public_key: &str,
) -> Result<Option<Release>, String> {
    if bytes.len() > MANIFEST_LIMIT || bytes.trim_ascii_start().first() != Some(&b'{') {
        return Err("invalid".into());
    }
    let release: Release = serde_json::from_slice(bytes).map_err(|_| "invalid")?;
    let version = stable(&release.version)?;
    if !(1..=ZIP_LIMIT).contains(&release.size) {
        return Err("invalid".into());
    }
    lower_hex::<32>(&release.sha256)?;
    let key = VerifyingKey::from_bytes(&lower_hex(public_key)?).map_err(|_| "invalid")?;
    let sig = Signature::from_bytes(&lower_hex(&release.signature)?);
    // Domain-separated UTF-8 with a final LF, independent of JSON key order.
    let message = format!(
        "BuildBay windows-x64\n{version}\n{}\n{}\n",
        release.size, release.sha256
    );
    key.verify_strict(message.as_bytes(), &sig)
        .map_err(|_| "invalid")?;
    Ok((version > stable(current)?).then_some(release))
}

pub fn verify(bytes: &[u8], current: &str) -> Result<Option<Release>, String> {
    signed_release(bytes, current, KEY.trim())
}

pub fn matches(release: &Release, bytes: &[u8]) -> bool {
    bytes.len() as u64 == release.size && format!("{:x}", Sha256::digest(bytes)) == release.sha256
}

fn allowed_redirect(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && match url.host_str() {
            Some("github.com") => url
                .path()
                .starts_with("/sudo-bcli/build-bay/releases/download/"),
            Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com") => true,
            _ => false,
        }
}

async fn get(url: String, seconds: u64) -> Result<Response, String> {
    let client = Client::builder()
        .https_only(true)
        .referer(false)
        .user_agent(concat!("BuildBay/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(seconds))
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() <= 4 && allowed_redirect(attempt.url()) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|_| "network")?;
    let response = client
        .get(url)
        .header("Cache-Control", "no-cache, no-store")
        .send()
        .await
        .map_err(|_| "network")?;
    if response.status() != StatusCode::OK {
        return Err("network".into());
    }
    Ok(response)
}

pub async fn check(current: &str) -> Result<Option<Release>, String> {
    let mut response = get(
        format!("{RELEASES}/latest/download/buildbay-update.json"),
        25,
    )
    .await?;
    if response
        .content_length()
        .is_some_and(|n| n > MANIFEST_LIMIT as u64)
    {
        return Err("invalid".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "network")? {
        if chunk.len() > MANIFEST_LIMIT - bytes.len() {
            return Err("invalid".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    verify(&bytes, current)
}

fn disk(error: io::Error) -> String {
    match error.kind() {
        io::ErrorKind::PermissionDenied => "permission",
        _ => "failed",
    }
    .into()
}

async fn stage(
    mut response: Response,
    release: &Release,
    dest: &Path,
    progress: impl Fn(u64, u64),
) -> Result<(), String> {
    if response.content_length().is_some_and(|n| n != release.size) {
        return Err("invalid".into());
    }
    let mut temp = tempfile::NamedTempFile::new_in(dest.parent().ok_or("failed")?).map_err(disk)?;
    let mut output = BufWriter::with_capacity(256 * 1024, temp.as_file_mut());
    let mut hash = Sha256::new();
    let mut count = 0;
    let mut last = Instant::now();
    progress(0, release.size);
    while let Some(chunk) = response.chunk().await.map_err(|_| "network")? {
        count += chunk.len() as u64;
        if count > release.size {
            return Err("invalid".into());
        }
        output.write_all(&chunk).map_err(disk)?;
        hash.update(&chunk);
        if count < release.size && last.elapsed() >= Duration::from_millis(100) {
            progress(count, release.size);
            last = Instant::now();
        }
    }
    if count != release.size || format!("{:x}", hash.finalize()) != release.sha256 {
        return Err("invalid".into());
    }
    output.flush().map_err(disk)?;
    drop(output);
    temp.as_file().sync_all().map_err(disk)?;
    temp.persist_noclobber(dest).map_err(|e| disk(e.error))?;
    progress(count, release.size);
    Ok(())
}

pub async fn download(
    release: &Release,
    dest: &Path,
    progress: impl Fn(u64, u64) + Send + Sync,
) -> Result<(), String> {
    let version = stable(&release.version)?;
    let url = format!("{RELEASES}/download/v{version}/BuildBay-{version}-windows-x64.zip");
    stage(get(url, 300).await?, release, dest, progress).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use std::fs;

    const ZIP: &[u8] = b"portable fixture";

    fn fixture(version: &str, size: u64) -> (Release, String) {
        // Test key only. Its signatures must never be accepted by the embedded key.
        let key = SigningKey::from_bytes(&[17; 32]);
        let sha256 = format!("{:x}", Sha256::digest(ZIP));
        let message = format!("BuildBay windows-x64\n{version}\n{size}\n{sha256}\n");
        let signature = key.sign(message.as_bytes());
        let hex = |bytes: &[u8]| bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
        let release = Release {
            version: version.into(),
            size,
            sha256,
            signature: hex(&signature.to_bytes()),
        };
        (release, hex(key.verifying_key().as_bytes()))
    }

    #[test]
    fn verifies_before_comparing_numeric_versions() {
        let (release, key) = fixture("0.3.10", ZIP.len() as u64);
        let data = serde_json::to_vec_pretty(&release).unwrap();
        assert_eq!(signed_release(&data, "0.3.9", &key).unwrap(), Some(release));
        for current in ["0.3.10", "0.3.11", "1.0.0"] {
            assert_eq!(signed_release(&data, current, &key).unwrap(), None);
        }
        assert!(verify(&data, "0.3.9").is_err());
        assert!(!VerifyingKey::from_bytes(&lower_hex(KEY.trim()).unwrap())
            .unwrap()
            .is_weak());
    }

    #[test]
    fn rejects_metadata_changes_even_for_an_old_version() {
        let (release, key) = fixture("0.3.2", ZIP.len() as u64);
        let original = serde_json::to_value(release).unwrap();
        for (field, value) in [
            ("version", "0.3.3".into()),
            ("size", 22.into()),
            ("sha256", "ab".repeat(32).into()),
            ("signature", "00".repeat(64).into()),
            ("signature", "é".repeat(64).into()),
            ("url", "https://example.org/bad.zip".into()),
        ] {
            let mut changed = original.clone();
            changed[field] = value;
            let data = serde_json::to_vec(&changed).unwrap();
            assert!(signed_release(&data, "0.3.4", &key).is_err(), "{field}");
        }
        assert!(signed_release(&vec![b' '; MANIFEST_LIMIT + 1], "0.3.1", &key).is_err());
    }

    #[test]
    fn rejects_nonstable_versions_and_invalid_sizes_even_if_signed() {
        for (version, size) in [
            ("0.3.2-rc.1", 1),
            ("0.3.2+dev", 1),
            ("v0.3.2", 1),
            ("0.3.02", 1),
            ("0.3.2", 0),
            ("0.3.2", ZIP_LIMIT + 1),
        ] {
            let (release, key) = fixture(version, size);
            assert!(signed_release(&serde_json::to_vec(&release).unwrap(), "0.3.1", &key).is_err());
        }
    }

    #[test]
    fn restricts_redirects_to_github_release_locations() {
        let allowed = |url: &str| allowed_redirect(&Url::parse(url).unwrap());
        assert!(allowed(
            "https://github.com/sudo-bcli/build-bay/releases/download/v0.3.1/file"
        ));
        assert!(allowed(
            "https://release-assets.githubusercontent.com/file?query"
        ));
        for bad in [
            "http://release-assets.githubusercontent.com/file",
            "https://github.com/other/repo/releases/download/file",
            "https://release-assets.githubusercontent.com.example.org/file",
            "https://user@objects.githubusercontent.com/file",
            "https://objects.githubusercontent.com:8443/file",
        ] {
            assert!(!allowed(bad));
        }
    }

    // Opt in only after publishing this build as the latest stable GitHub release.
    #[test]
    #[ignore = "downloads the public signed manifest and portable ZIP"]
    fn live_latest_release() {
        tauri::async_runtime::block_on(async {
            let current = env!("CARGO_PKG_VERSION");
            let release = check("0.3.0")
                .await
                .unwrap()
                .expect("expected a signed release");
            assert_eq!(
                release.version, current,
                "latest tag does not match this build"
            );
            let manifest = serde_json::to_vec(&release).unwrap();
            assert_eq!(verify(&manifest, current).unwrap(), None);
            let dir = tempfile::tempdir().unwrap();
            let path = dir.path().join("download.zip");
            download(&release, &path, |_, _| {}).await.unwrap();
            let bytes = fs::read(path).unwrap();
            assert!(matches(&release, &bytes));
            let mut zip = zip::ZipArchive::new(io::Cursor::new(bytes)).unwrap();
            for name in ["BuildBay.exe", "WebView2Loader.dll"] {
                let entry = format!("BuildBay-{current}-windows-x64/{name}");
                assert!(zip.by_name(&entry).unwrap().is_file());
            }
            println!(
                "Verified Build Bay {current} ({} bytes) SHA-256 {}",
                release.size, release.sha256
            );
        });
    }

    #[test]
    fn publishes_only_complete_verified_downloads_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("测试 update.zip");
        let (release, _) = fixture("0.3.2", ZIP.len() as u64);
        let save = |bytes: &[u8]| {
            let response = tauri::http::Response::new(bytes.to_vec()).into();
            tauri::async_runtime::block_on(stage(response, &release, &path, |_, _| {}))
        };
        for bad in [
            b"portable fixturE".as_slice(),
            b"short",
            b"portable fixture!",
        ] {
            assert!(!matches(&release, bad));
            assert!(save(bad).is_err());
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        }
        save(ZIP).unwrap();
        assert!(matches(&release, &fs::read(&path).unwrap()));
        fs::write(&path, b"keep").unwrap();
        assert!(save(ZIP).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"keep");
    }
}
