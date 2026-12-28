//! Portable transaction. The running executable is never overwritten.
//! A short-lived copy of this binary owns the swap, launch check and rollback.
//! Its directory and target files are derived from its own path, never from IPC.
use super::CURRENT;
use crate::self_feed::{self, Release};
use sha2::{Digest, Sha256};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{self, Cursor, Read, Write},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
    process::{Child, Command},
    thread,
    time::{Duration, Instant},
};
use tauri::Emitter;

type Result<T> = std::result::Result<T, String>;
const EXE: &str = "BuildBay.exe";
const DLL: &str = "WebView2Loader.dll";
const WORKER: &str = "BuildBayUpdate.exe";
const PREFIX: &str = ".buildbay-update-";
const MANIFEST: &str = "update.json";
const ZIP: &str = "update.zip";
const OLD: [&str; 2] = ["previous.dll", "previous.exe"];
const NEW: [&str; 2] = ["next.dll", "next.exe"];
const FILES: [&str; 2] = [DLL, EXE];
const FILE_LIMIT: u64 = 128 << 20;

fn disk(e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::PermissionDenied => "permission",
        io::ErrorKind::AlreadyExists | io::ErrorKind::WouldBlock => "busy",
        _ => "failed",
    }
    .into()
}

fn plain(path: &Path, directory: bool) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| {
        m.file_attributes() & 0x400 == 0 && // FILE_ATTRIBUTE_REPARSE_POINT
        if directory { m.is_dir() } else { m.is_file() && !m.permissions().readonly() }
    })
}

fn valid_stage(name: &str) -> bool {
    name.strip_prefix(PREFIX)
        .is_some_and(|s| s.len() == 12 && s.bytes().all(|c| c.is_ascii_alphanumeric()))
}

pub(super) fn location() -> Result<PathBuf> {
    let exe = env::current_exe().map_err(disk)?;
    let dir = exe.parent().ok_or("unsupported")?;
    if !cfg!(feature = "custom-protocol")
        || !exe.file_name().is_some_and(|n| n.eq_ignore_ascii_case(EXE))
        || !plain(dir, true)
        || !FILES.iter().all(|f| plain(&dir.join(f), false))
    {
        return Err("unsupported".into());
    }
    Ok(dir.to_owned())
}

fn create(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut f = File::create_new(path).map_err(disk)?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(disk)
}

fn bounded(path: &Path, limit: u64) -> Result<Vec<u8>> {
    if !plain(path, false) {
        return Err("invalid".into());
    }
    let mut bytes = Vec::new();
    File::open(path)
        .map_err(disk)?
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(disk)?;
    if bytes.len() as u64 > limit {
        return Err("invalid".into());
    }
    Ok(bytes)
}

pub(super) async fn prepare(app: &tauri::AppHandle, release: Release) -> Result<()> {
    let dir = location()?;
    let stage = tempfile::Builder::new()
        .prefix(PREFIX)
        .rand_bytes(12)
        .tempdir_in(&dir)
        .map_err(disk)?;
    self_feed::download(&release, &stage.path().join(ZIP), |received, total| {
        let _ = app.emit(
            "self-update-progress",
            serde_json::json!({"received":received,"total":total}),
        );
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || {
        let path = stage.path();
        create(
            &path.join(MANIFEST),
            &serde_json::to_vec(&release).map_err(|_| "invalid")?,
        )?;
        create(&path.join(WORKER), &bounded(&dir.join(EXE), FILE_LIMIT)?)?;
        create(&path.join(DLL), &bounded(&dir.join(DLL), FILE_LIMIT)?)?;
        let mut helper = Command::new(path.join(WORKER))
            .current_dir(path)
            .arg("--buildbay-apply")
            .spawn()
            .map_err(disk)?;
        if !ready(&mut helper, &path.join("prepared"), 45) {
            stop(&mut helper);
            return Err("failed".into());
        }
        // Never exit before the helper has independently verified the signed
        // payload, acquired the folder lock and flushed both backup copies.
        if let Err(e) = create(&path.join("go"), b"") {
            stop(&mut helper);
            return Err(e);
        }
        let _ = stage.keep();
        Ok(())
    })
    .await
    .map_err(|_| "failed")?
}

fn ready(child: &mut Child, marker: &Path, seconds: u64) -> bool {
    let deadline = Instant::now() + Duration::from_secs(seconds);
    while Instant::now() < deadline && matches!(child.try_wait(), Ok(None)) {
        if plain(marker, false) {
            return true;
        }
        thread::sleep(Duration::from_millis(100));
    }
    false
}

fn stop(child: &mut Child) {
    if matches!(child.try_wait(), Ok(None)) && child.kill().is_ok() {
        let _ = child.wait();
    }
}

// The ZIP also contains user-editable examples and a README. Only two exact
// entries are ever read. Nothing in the archive can supply a destination path.
fn extract(zip: &[u8], version: &str, stage: &Path) -> Result<()> {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).map_err(|_| "invalid")?;
    if archive.len() > 128 {
        return Err("invalid".into());
    }
    for (i, file) in FILES.iter().enumerate() {
        let name = format!("BuildBay-{version}-windows-x64/{file}");
        let mut part = archive.by_name(&name).map_err(|_| "invalid")?;
        if !part.is_file() || part.is_symlink() || part.size() > FILE_LIMIT {
            return Err("invalid".into());
        }
        let mut bytes = Vec::new();
        (&mut part)
            .take(FILE_LIMIT + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "invalid")?;
        if !bytes.starts_with(b"MZ") || bytes.len() as u64 != part.size() {
            return Err("invalid".into());
        }
        create(&stage.join(NEW[i]), &bytes)?;
    }
    Ok(())
}

fn payload_hashes(stage: &Path) -> Result<[[u8; 32]; 2]> {
    let mut hashes = [[0; 32]; 2];
    for (i, name) in NEW.iter().enumerate() {
        hashes[i] = Sha256::digest(bounded(&stage.join(name), FILE_LIMIT)?).into();
    }
    Ok(hashes)
}

fn preflight(dir: &Path, stage: &Path) -> Result<(String, [[u8; 32]; 2])> {
    let manifest = bounded(&stage.join(MANIFEST), self_feed::MANIFEST_LIMIT as u64)?;
    let release = self_feed::verify(&manifest, CURRENT)?.ok_or("changed")?;
    let archive = bounded(&stage.join(ZIP), release.size)?;
    if !self_feed::matches(&release, &archive) {
        return Err("invalid".into());
    }
    extract(&archive, &release.version, stage)?;
    for (i, source) in [DLL, WORKER].iter().enumerate() {
        let original = bounded(&dir.join(FILES[i]), FILE_LIMIT)?;
        if original != bounded(&stage.join(source), FILE_LIMIT)? {
            return Err("changed".into());
        }
        create(&stage.join(OLD[i]), &original)?;
    }
    Ok((release.version, payload_hashes(stage)?))
}

fn retry(seconds: u64, mut check: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + Duration::from_secs(seconds);
    loop {
        if check() {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        thread::sleep(Duration::from_millis(150));
    }
}

fn unlocked(dir: &Path) -> bool {
    FILES.iter().all(|file| {
        OpenOptions::new()
            .write(true)
            .share_mode(0)
            .open(dir.join(file))
            .is_ok()
    })
}

fn launch(dir: &Path, stage: &Path, expected: &str) -> io::Result<Child> {
    Command::new(dir.join(EXE))
        .current_dir(dir)
        .arg("--buildbay-restarted")
        .arg(stage.file_name().unwrap())
        .arg(expected)
        .spawn()
}

// Replace DLL first, then EXE. Track exactly which originals need restoring.
// The backup is retained if another process prevents restoration.
fn replace(dir: &Path, stage: &Path, validate: impl FnOnce() -> bool) -> Result<bool> {
    let mut moved = 0;
    for (i, name) in FILES.iter().enumerate() {
        if fs::rename(stage.join(NEW[i]), dir.join(name)).is_err() {
            break;
        }
        moved += 1;
    }
    if moved == FILES.len() && validate() {
        return Ok(true);
    }
    for i in (0..moved).rev() {
        if !retry(10, || {
            fs::rename(stage.join(OLD[i]), dir.join(FILES[i])).is_ok()
        }) {
            return Err("failed".into());
        }
    }
    Ok(false)
}

pub(super) fn apply() -> Result<()> {
    let exe = env::current_exe().map_err(disk)?;
    let stage = exe.parent().ok_or("invalid")?;
    let dir = stage.parent().ok_or("invalid")?;
    if exe.file_name().is_none_or(|s| s != WORKER)
        || !plain(dir, true)
        || !plain(stage, true)
        || !stage
            .file_name()
            .and_then(|s| s.to_str())
            .is_some_and(valid_stage)
    {
        return Err("invalid".into());
    }
    // FILE_FLAG_DELETE_ON_CLOSE. create_new never opens or deletes an existing user file.
    let _lock = OpenOptions::new()
        .create_new(true)
        .write(true)
        .share_mode(0)
        .custom_flags(0x04000000)
        .open(dir.join(".buildbay-updating.lock"))
        .map_err(disk)?;
    let (version, verified) = preflight(dir, stage)?;
    create(&stage.join("prepared"), b"")?;
    if !retry(15, || plain(&stage.join("go"), false)) {
        return Err("failed".into());
    }
    let available = retry(20, || unlocked(dir));
    // Another copy or installer may have changed the folder while we waited.
    // Don't replace or launch a different executable in that case.
    for (i, file) in FILES.iter().enumerate() {
        if bounded(&dir.join(file), FILE_LIMIT)? != bounded(&stage.join(OLD[i]), FILE_LIMIT)? {
            return Err("changed".into());
        }
    }
    let updated = available
        && payload_hashes(stage).is_ok_and(|value| value == verified)
        && replace(dir, stage, || {
            let Ok(mut next) = launch(dir, stage, &version) else {
                return false;
            };
            if ready(&mut next, &stage.join("started"), 60) {
                return true;
            }
            stop(&mut next);
            false
        })?;
    if !updated {
        launch(dir, stage, "rollback").map_err(disk)?;
    }
    create(&stage.join("finished"), b"")
}

pub(super) fn confirm() -> bool {
    let mut args = env::args_os().skip(1);
    if args.next().as_deref() != Some(std::ffi::OsStr::new("--buildbay-restarted")) {
        return false;
    }
    let Some(name) = args
        .next()
        .and_then(|s| s.into_string().ok())
        .filter(|s| valid_stage(s))
    else {
        return false;
    };
    let Some(expected) = args.next().and_then(|s| s.into_string().ok()) else {
        return false;
    };
    let Ok(dir) = location() else { return false };
    let stage = dir.join(name);
    let rollback = expected == "rollback";
    if (!rollback && expected != CURRENT)
        || !plain(&stage, true)
        || !plain(&stage.join("go"), false)
    {
        return false;
    }
    if !rollback && create(&stage.join("started"), b"").is_err() {
        return false;
    }
    thread::spawn(move || {
        if retry(15, || {
            plain(&stage, true)
                && plain(&stage.join("finished"), false)
                && fs::remove_file(stage.join(WORKER)).is_ok()
        }) {
            for f in [DLL, MANIFEST, ZIP, "prepared", "go", "started", "finished"]
                .into_iter()
                .chain(OLD)
                .chain(NEW)
            {
                let _ = fs::remove_file(stage.join(f));
            }
            let _ = fs::remove_dir(stage);
        }
    });
    rollback
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_name_cannot_address_another_directory() {
        assert!(valid_stage(".buildbay-update-MySession123"));
        for invalid in [
            "..",
            ".buildbay-update-abc/../../xy",
            "C:\\other",
            ".buildbay-update-0123456789AB.",
        ] {
            assert!(!valid_stage(invalid));
        }
    }

    #[test]
    fn replace_both_and_recover_from_partial_swap_or_bad_launch() {
        for (partial, boot) in [(false, true), (false, false), (true, false)] {
            let folder = tempfile::tempdir().unwrap();
            let dir = folder.path();
            let scratch = tempfile::tempdir_in(dir).unwrap();
            let stage = scratch.path();
            create(&dir.join("user.json"), b"personal").unwrap();
            for (i, file) in FILES.iter().enumerate() {
                create(&dir.join(file), &[i as u8]).unwrap();
                create(&stage.join(OLD[i]), &[i as u8]).unwrap();
                if !partial || i == 0 {
                    create(&stage.join(NEW[i]), &[10 + i as u8]).unwrap();
                }
            }
            let ok = replace(dir, stage, || {
                assert!(!partial);
                assert_eq!(fs::read(dir.join(EXE)).unwrap(), [11]);
                assert_eq!(fs::read(dir.join(DLL)).unwrap(), [10]);
                boot
            })
            .unwrap();
            assert_eq!(ok, boot);
            for (i, file) in FILES.iter().enumerate() {
                assert_eq!(
                    fs::read(dir.join(file)).unwrap(),
                    [i as u8 + if boot { 10 } else { 0 }]
                );
            }
            assert_eq!(fs::read(dir.join("user.json")).unwrap(), b"personal");
        }
    }

    #[test]
    fn extracts_only_exact_portable_binaries() {
        let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for name in [
            "BuildBay-1.2.3-windows-x64/BuildBay.exe",
            "BuildBay-1.2.3-windows-x64/WebView2Loader.dll",
            "BuildBay-1.2.3-windows-x64/README.md",
            "../user.json",
            "also/BuildBay.exe",
        ] {
            archive
                .start_file(name, zip::write::SimpleFileOptions::default())
                .unwrap();
            archive.write_all(b"MZ test fixture").unwrap();
        }
        let archive = archive.finish().unwrap().into_inner();
        let root = tempfile::tempdir().unwrap();
        let stage = tempfile::tempdir_in(root.path()).unwrap();
        assert!(extract(b"broken", "1.2.3", stage.path()).is_err());
        assert!(extract(&archive, "1.2.4", stage.path()).is_err());
        extract(&archive, "1.2.3", stage.path()).unwrap();
        assert!(!root.path().join("user.json").exists());
        assert_eq!(fs::read_dir(stage.path()).unwrap().count(), 2);
        for f in NEW {
            assert_eq!(fs::read(stage.path().join(f)).unwrap(), b"MZ test fixture");
        }
    }

    #[test]
    #[ignore = "checks the signed local ZIP before publishing"]
    fn signed_local_release() {
        let dir =
            PathBuf::from(env::var_os("BUILDBAY_RELEASE_DIR").expect("Set BUILDBAY_RELEASE_DIR"));
        let bytes = fs::read(dir.join("buildbay-update.json")).unwrap();
        let release = self_feed::verify(&bytes, "0.3.0").unwrap().unwrap();
        assert_eq!(release.version, CURRENT);
        assert_eq!(self_feed::verify(&bytes, CURRENT).unwrap(), None);
        let bytes = fs::read(dir.join(format!("BuildBay-{CURRENT}-windows-x64.zip"))).unwrap();
        assert!(self_feed::matches(&release, &bytes));
        let stage = tempfile::tempdir().unwrap();
        extract(&bytes, CURRENT, stage.path()).unwrap();
        let release_dir = env::current_exe().unwrap();
        let release_dir = release_dir
            .ancestors()
            .find(|d| d.file_name().is_some_and(|s| s == "release"))
            .unwrap();
        for (i, name) in FILES.iter().enumerate() {
            assert!(
                fs::read(stage.path().join(NEW[i])).unwrap()
                    == fs::read(release_dir.join(name)).unwrap()
            );
        }
    }
}
