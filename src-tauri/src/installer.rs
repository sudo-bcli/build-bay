//! Verify downloads on the target volume before publishing a package or extracting a ZIP.

use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, BufWriter, Read, Seek, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use tauri::Emitter;

const DOWNLOAD_LIMIT: u64 = 4 << 30;
const UNPACK_LIMIT: u64 = 16 << 30;
const FILE_LIMIT: usize = 100_000;

fn disk(e: io::Error) -> String {
    format!("无法读写安装文件：{e}")
}

fn network(e: reqwest::Error) -> String {
    format!("下载安装包失败：{}", e.without_url())
}

// Validate both separators even when linting or testing outside Windows.
fn check_component(name: &str) -> Result<(), String> {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    let port = stem
        .strip_prefix("COM")
        .or_else(|| stem.strip_prefix("LPT"));
    if name.is_empty()
        || name.ends_with([' ', '.'])
        || name.contains(['/', '\\', ':', '"', '<', '>', '|', '?', '*'])
        || name.chars().any(char::is_control)
        || matches!(
            stem.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
        )
        || port.is_some_and(|s| s.chars().count() == 1 && "0123456789¹²³".contains(s))
    {
        return Err("安装路径含有不安全的名称".into());
    }
    Ok(())
}

fn relative(name: &str) -> Result<PathBuf, String> {
    let mut path = PathBuf::new();
    for part in name.split(['/', '\\']) {
        check_component(part)?;
        path.push(part);
    }
    Ok(path)
}

fn directory(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(disk)?;
    let meta = fs::symlink_metadata(path).map_err(disk)?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Reject junctions as well as symlinks.
        if meta.file_attributes() & 0x400 != 0 {
            return Err("安装目录不能是重解析点".into());
        }
    }
    if !meta.is_dir() {
        return Err("安装位置必须是普通目录".into());
    }
    Ok(())
}

fn ensure_new(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(disk(e)),
        Ok(_) => Err("目标已存在，请另选位置或直接添加已有程序".into()),
    }
}

fn verify(hash: Sha256, expected: &str) -> Result<(), String> {
    if !format!("{:x}", hash.finalize()).eq_ignore_ascii_case(expected) {
        return Err("SHA-256 校验不匹配，已放弃下载内容".into());
    }
    Ok(())
}

fn checked_url(url: &str, sha256: &str) -> Result<reqwest::Url, String> {
    if sha256.len() != 64 || !sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("需要 64 位十六进制 SHA-256 校验值".into());
    }
    let url = reqwest::Url::parse(url).map_err(|_| "无效下载地址")?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return Err("只能使用不含登录凭据的 HTTPS 下载地址".into());
    }
    Ok(url)
}

fn suffix(name: &str) -> Result<&'static str, String> {
    check_component(name)?;
    let lower = name.to_ascii_lowercase();
    [".dmg", ".zip", ".tar.xz", ".appimage"]
        .into_iter()
        .find(|ext| lower.len() > ext.len() && lower.ends_with(ext))
        .ok_or_else(|| "只支持保存 .dmg、.zip、.tar.xz 或 .AppImage 安装包".into())
}

fn package_name(url: &reqwest::Url) -> Result<String, String> {
    let segment = url
        .path_segments()
        .and_then(|mut parts| parts.next_back())
        .ok_or("下载地址缺少文件名")?;
    let name = percent_encoding::percent_decode_str(segment)
        .decode_utf8()
        .map_err(|_| "安装包文件名不是有效的 UTF-8")?;
    suffix(&name)?;
    Ok(name.into_owned())
}

fn save_destination(path: &Path, suggested: &str) -> Result<(), String> {
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or("请提供有效的文件名")?;
    if !path.is_absolute() || suffix(name)? != suffix(suggested)? {
        return Err("请保留安装包原有的扩展名，并选择本地绝对路径".into());
    }
    ensure_new(path)
}

fn persist(file: tempfile::NamedTempFile, destination: &Path) -> Result<(), String> {
    file.as_file().sync_all().map_err(disk)?;
    // The destination could appear during a long download. Never replace it.
    file.persist_noclobber(destination)
        .map_err(|e| disk(e.error))?;
    Ok(())
}

pub async fn download_file(
    app: &tauri::AppHandle,
    url: &str,
    sha256: &str,
    english: bool,
) -> Result<Option<PathBuf>, String> {
    let url = checked_url(url, sha256)?;
    let suggested = package_name(&url)?;
    let extension = suggested.rsplit('.').next().ok_or("文件名缺少扩展名")?;
    let picked = rfd::AsyncFileDialog::new()
        .set_title(if english {
            "Save package"
        } else {
            "保存安装包"
        })
        .add_filter(if english { "Package" } else { "安装包" }, &[extension])
        .set_file_name(&suggested)
        .save_file()
        .await;
    let Some(file) = picked else { return Ok(None) };
    let path = file.path().to_owned();
    save_destination(&path, &suggested)?;
    let parent = path.parent().ok_or("请选择保存目录")?;
    let mut staged = tempfile::NamedTempFile::new_in(parent).map_err(disk)?;
    download(app, staged.as_file_mut(), url, sha256, false).await?;
    persist(staged, &path)?;
    Ok(Some(path))
}

async fn download(
    app: &tauri::AppHandle,
    file: &mut File,
    url: reqwest::Url,
    expected: &str,
    extract: bool,
) -> Result<(), String> {
    let mut response = reqwest::Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(90))
        .timeout(Duration::from_secs(7200))
        .user_agent(concat!("BuildBay/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(network)?
        .get(url)
        .send()
        .await
        .map_err(network)?
        .error_for_status()
        .map_err(network)?;
    let total = response.content_length();
    if total.is_some_and(|size| size > DOWNLOAD_LIMIT) {
        return Err("安装包超过 4 GiB".into());
    }
    let notify = |received: u64, stage: &str| {
        let _ = app.emit(
            "install-progress",
            serde_json::json!({
                "received": received, "total": total, "stage": stage
            }),
        );
    };
    let mut output = BufWriter::with_capacity(256 * 1024, file);
    let mut hash = Sha256::new();
    let mut received = 0;
    let mut last = Instant::now();
    notify(0, "download");
    while let Some(bytes) = response.chunk().await.map_err(network)? {
        received += bytes.len() as u64;
        if received > DOWNLOAD_LIMIT {
            return Err("安装包超过 4 GiB".into());
        }
        output.write_all(&bytes).map_err(disk)?;
        hash.update(&bytes);
        if last.elapsed() >= Duration::from_millis(120) {
            notify(received, "download");
            last = Instant::now();
        }
    }
    output.flush().map_err(disk)?;
    verify(hash, expected)?;
    notify(received, if extract { "extract" } else { "download" });
    Ok(())
}

fn publish(zip: impl Read + Seek, destination: &Path, exe: &Path) -> Result<PathBuf, String> {
    let mut archive = zip::ZipArchive::new(zip).map_err(|e| format!("无法读取 ZIP：{e}"))?;
    if archive.len() > FILE_LIMIT {
        return Err("ZIP 内的文件过多".into());
    }
    let parent = destination.parent().ok_or("无效安装目录")?;
    let stage = tempfile::tempdir_in(parent).map_err(disk)?;
    let mut left = UNPACK_LIMIT;
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| format!("无法读取 ZIP 文件：{e}"))?;
        let mode = entry.unix_mode().unwrap_or(0) & 0o170000;
        if !matches!(mode, 0 | 0o100000 | 0o040000) {
            return Err("不允许在安装包中包含链接或特殊文件".into());
        }
        let name = entry.name();
        let path = stage
            .path()
            .join(relative(name.strip_suffix(['/', '\\']).unwrap_or(name))?);
        if entry.is_dir() {
            fs::create_dir_all(path).map_err(disk)?;
            continue;
        }
        let size = entry.size();
        left = left.checked_sub(size).ok_or("解压后超过 16 GiB")?;
        fs::create_dir_all(path.parent().ok_or("无效 ZIP 路径")?).map_err(disk)?;
        // create_new also rejects duplicate file names on case-insensitive volumes.
        let mut output = File::options()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(disk)?;
        if io::copy(&mut entry.take(size + 1), &mut output).map_err(disk)? != size {
            return Err("解压后的文件大小与清单不符".into());
        }
    }
    let entrypoint = stage.path().join(exe);
    if !entrypoint.is_file() {
        return Err("ZIP 内没有找到指定的启动程序，请核对相对路径".into());
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        // No ZIP permission bits are trusted, even for the executable.
        fs::set_permissions(entrypoint, fs::Permissions::from_mode(0o700)).map_err(disk)?;
    }
    ensure_new(destination)?;
    fs::rename(stage.path(), destination).map_err(disk)?;
    let _ = stage.keep();
    Ok(destination.join(exe))
}

pub async fn install(
    app: &tauri::AppHandle,
    root: &Path,
    app_id: &str,
    version: &str,
    url: &str,
    sha256: &str,
    executable: &str,
) -> Result<PathBuf, String> {
    if cfg!(target_os = "macos") {
        return Err("macOS 请先保存安装包，手动安装后选择 .app".into());
    }
    check_component(app_id)?;
    check_component(version)?;
    let exe = relative(executable)?;
    #[cfg(windows)]
    if !exe
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.eq_ignore_ascii_case("exe"))
    {
        return Err("需要 ZIP 内 .exe 的相对路径".into());
    }
    let url = checked_url(url, sha256)?;
    if !root.is_absolute() {
        return Err("管理目录必须是绝对路径".into());
    }
    directory(root)?;
    let base = root.join(app_id);
    directory(&base)?;
    let destination = base.join(version);
    ensure_new(&destination)?;
    let mut file = tempfile::tempfile_in(&base).map_err(disk)?;
    download(app, &mut file, url, sha256, true).await?;
    tauri::async_runtime::spawn_blocking(move || {
        directory(&base)?;
        file.rewind().map_err(disk)?;
        publish(file, &destination, &exe)
    })
    .await
    .map_err(|e| format!("解压任务失败：{e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use zip::{write::SimpleFileOptions, ZipWriter};

    fn package(name: &str) -> Cursor<Vec<u8>> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(b"test").unwrap();
        zip.finish().unwrap()
    }

    #[test]
    fn validates_sha256() {
        let hash = Sha256::new().chain_update(b"abc");
        assert!(verify(hash.clone(), &"0".repeat(64)).is_err());
        verify(
            hash,
            "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD",
        )
        .unwrap();
    }

    #[test]
    fn package_name_uses_only_the_decoded_final_segment() {
        let digest = "ab".repeat(32);
        let url = checked_url(
            "https://example.org/releases/%E5%B2%9B%20game.AppImage?x=ignore.exe",
            &digest,
        )
        .unwrap();
        assert_eq!(package_name(&url).unwrap(), "岛 game.AppImage");
        for name in ["test.dmg", "test.tar.xz", "app.ZIP", "app.AppImage"] {
            assert!(suffix(name).is_ok());
        }
        for tail in [
            "game.zip.exe",
            "data.xz",
            "folder%2Ffile.dmg",
            "%5Ctest.zip",
            "bad%00.zip",
            "NUL.zip",
            ".zip",
            "%ff.zip",
            "app.zip/",
        ] {
            let url = checked_url(&format!("https://example.org/{tail}"), &digest).unwrap();
            assert!(package_name(&url).is_err(), "{tail}");
        }
        assert!(checked_url("https://u:p@example.org/game.zip", &digest).is_err());
        assert!(checked_url("http://example.org/game.zip", &digest).is_err());
        assert!(checked_url("https://example.org/game.zip", "xx").is_err());
    }

    #[test]
    fn downloads_keep_the_suffix_and_never_replace_an_existing_file() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("另一名称.tar.xz");
        let suggested = "demo.tar.xz";
        save_destination(&target, suggested).unwrap();
        for name in ["demo.exe", "demo.zip", "demo.tar.xz.bat", "demo.xz"] {
            assert!(save_destination(&dir.path().join(name), suggested).is_err());
        }
        let mut first = tempfile::NamedTempFile::new_in(dir.path()).unwrap();
        first.write_all(b"original").unwrap();
        let second = tempfile::NamedTempFile::new_in(dir.path()).unwrap();
        persist(first, &target).unwrap();
        assert!(save_destination(&target, suggested).is_err());
        assert!(persist(second, &target).is_err());
        assert_eq!(fs::read(target).unwrap(), b"original");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_enables_execution_only_for_the_requested_entry() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("4.6");
        let name = "Godot_v4.6-stable_linux.x86_64";
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for filename in [name, "bin/untrusted"] {
            zip.start_file(
                filename,
                SimpleFileOptions::default().unix_permissions(0o777),
            )
            .unwrap();
            zip.write_all(b"sample").unwrap();
        }
        let path = publish(zip.finish().unwrap(), &dest, Path::new(name)).unwrap();
        let mode = |file: &Path| file.metadata().unwrap().permissions().mode();
        assert_eq!(mode(&path) & 0o777, 0o700);
        assert_eq!(mode(&dest.join("bin/untrusted")) & 0o111, 0);
    }

    #[test]
    fn publishes_only_complete_new_installations() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("1.0");
        let exe = Path::new("游戏 1/app.exe");
        assert!(publish(package("wrong.exe"), &dest, exe).is_err());
        assert!(!dest.exists());
        let installed = publish(package("游戏 1/app.exe"), &dest, exe).unwrap();
        assert_eq!(fs::read(&installed).unwrap(), b"test");
        fs::write(&installed, b"keep").unwrap();
        assert!(publish(package("游戏 1/app.exe"), &dest, exe).is_err());
        assert_eq!(fs::read(&installed).unwrap(), b"keep");
    }

    #[test]
    fn rejects_unsafe_names_and_archives() {
        let dir = tempfile::tempdir().unwrap();
        let dest = dir.path().join("1.0");
        let exe = Path::new("app.exe");
        for name in [
            "../app.exe",
            r"..\app.exe",
            "C:/app.exe",
            "/app.exe",
            "prn.exe",
            "com1.exe",
            "file:app.exe",
            "dir./app.exe",
            "foo//bar",
        ] {
            assert!(relative(name).is_err(), "{name}");
        }
        assert!(publish(package("../app.exe"), &dest, exe).is_err());
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        zip.add_symlink("app.exe", "../app.exe", SimpleFileOptions::default())
            .unwrap();
        assert!(publish(zip.finish().unwrap(), &dest, exe).is_err());
        assert!(fs::read_dir(dir.path()).unwrap().next().is_none());
    }
}
