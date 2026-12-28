//! Optional Windows adapter. Only local Extras manifests can select an operation.
use crate::library::{Result, Version};
use serde_json::{json, Value};

#[tauri::command]
pub async fn scoop_info() -> Result<Value> {
    #[cfg(windows)]
    if let Some(root) = local::root() {
        return tauri::async_runtime::spawn_blocking(move || local::info(&root))
            .await
            .map_err(|e| format!("无法读取 Scoop：{e}"));
    }
    Ok(json!({"available":false, "packages":{}}))
}

#[tauri::command]
pub async fn scoop_install(id: String, version: String) -> Result<Vec<Version>> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || local::run(&id, &version))
            .await
            .map_err(|e| format!("Scoop 任务中断：{e}"))?
    }
    #[cfg(not(windows))]
    {
        let _ = (id, version);
        Err("Scoop 安装仅支持 Windows".into())
    }
}

#[cfg(any(windows, test))]
mod local {
    use super::*;
    use crate::library;
    #[cfg(windows)]
    use std::{env, path::PathBuf};
    use std::{fs, path::Path};

    const APPS: [(&str, &str); 3] = [
        ("blender", "blender.exe"),
        ("krita", "bin/krita.exe"),
        ("godot", "godot.exe"),
    ];
    #[cfg(windows)]
    const SCRIPT: &str = "apps/scoop/current/bin/scoop.ps1";

    #[cfg(windows)]
    pub(super) fn root() -> Option<PathBuf> {
        env::var_os("SCOOP")
            .map(PathBuf::from)
            .or_else(|| env::var_os("USERPROFILE").map(|d| PathBuf::from(d).join("scoop")))
            .filter(|p| p.is_absolute() && p.join(SCRIPT).is_file())
    }

    fn read_json(path: &Path) -> Option<Value> {
        let meta = fs::metadata(path).ok()?;
        if !meta.is_file() || meta.len() > 1024 * 1024 {
            return None;
        }
        let text = fs::read_to_string(path).ok()?;
        serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()
    }

    fn package(root: &Path, id: &str) -> Option<(String, bool)> {
        let manifest = read_json(
            &root
                .join("buckets/extras/bucket")
                .join(format!("{id}.json")),
        )?;
        let version = manifest["version"]
            .as_str()
            .filter(|v| library::component(v))?;
        Some((
            version.to_owned(),
            root.join("apps").join(id).join("current").is_dir(),
        ))
    }

    pub(super) fn info(root: &Path) -> Value {
        let mut packages = json!({});
        for (id, _) in APPS {
            if let Some((version, installed)) = package(root, id) {
                packages[id] = json!({ "version":version, "installed":installed });
            }
        }
        json!({"available":true, "packages":packages})
    }

    // Resolve the exact ID before accessing the filesystem. Neither an imported
    // profile nor a version string can specify PowerShell arguments.
    fn plan(root: &Path, requested: &str, version: &str) -> Result<(Vec<String>, Version)> {
        let (id, exe) = APPS
            .into_iter()
            .find(|(id, _)| *id == requested)
            .ok_or("Scoop 仅支持内置的 Blender、Krita 和 Godot")?;
        let (latest, installed) = package(root, id).ok_or("未找到有效的 Scoop Extras 清单")?;
        if latest != version {
            return Err("Scoop 清单已变化，请刷新后重新确认版本".into());
        }
        let base = root.join("apps").join(id);
        let args = if installed {
            // Scoop update follows the source recorded at installation, which
            // may differ from Extras even for the same app name.
            let current = base.join("current");
            let mut record = current.join("scoop-install.json");
            if !record.exists() {
                record = current.join("install.json");
            }
            let data = read_json(&record).ok_or("无法核实 Scoop 的安装来源，请在 Scoop 中检查")?;
            if data["bucket"] != "extras" || !data["url"].is_null() {
                return Err("现有安装并非来自 Scoop Extras，请使用原来源管理".into());
            }
            vec!["update".into(), id.into()]
        } else {
            vec![
                "install".into(),
                format!("extras/{id}"),
                "--no-update-scoop".into(),
            ]
        };
        let target = Version {
            path: base.join(&latest).join(exe),
            version: latest,
            origin: "Scoop".into(),
        };
        Ok((args, target))
    }

    #[cfg(windows)]
    pub(super) fn run(id: &str, version: &str) -> Result<Vec<Version>> {
        use std::{
            os::windows::process::CommandExt,
            process::{Command, Stdio},
            sync::Mutex,
        };
        static BUSY: Mutex<()> = Mutex::new(());
        let _guard = BUSY.try_lock().map_err(|_| "Scoop 正在处理另一项任务")?;
        let root = root().ok_or("未检测到本机 Scoop")?;
        let (args, target) = plan(&root, id, version)?;
        if !library::exe_path(&target.path) {
            return Err("Scoop 目录必须位于本机磁盘".into());
        }
        if !target.path.is_file() {
            let shell = PathBuf::from(env::var_os("SystemRoot").ok_or("找不到 Windows 系统目录")?)
                .join("System32/WindowsPowerShell/v1.0/powershell.exe");
            let status = Command::new(shell)
                .current_dir(&root)
                .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-File"])
                .arg(root.join(SCRIPT))
                .args(args)
                .creation_flags(0x08000000) // CREATE_NO_WINDOW
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map_err(|e| format!("无法启动 Scoop：{e}"))?;
            if !status.success() {
                return Err(format!(
                    "Scoop 操作失败（{status}），请检查网络、PowerShell 执行策略和 Scoop 状态"
                ));
            }
            if !target.path.is_file() {
                return Err(
                    "未找到指定版本。Scoop 可能刷新了清单或保留了锁定版本，请重新扫描".into(),
                );
            }
        }
        Ok(vec![target])
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn reads_local_manifests_and_allows_only_the_displayed_version() {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            let bucket = root.join("buckets/extras/bucket");
            fs::create_dir_all(&bucket).unwrap();
            for (id, version) in [("krita", "5.3"), ("godot", "../bad"), ("other", "1.0")] {
                fs::write(
                    bucket.join(format!("{id}.json")),
                    json!({"version": version}).to_string(),
                )
                .unwrap();
            }
            assert_eq!(
                info(root)["packages"],
                json!({"krita":{"version":"5.3","installed":false}})
            );
            let (args, target) = plan(root, "krita", "5.3").unwrap();
            assert_eq!(args, ["install", "extras/krita", "--no-update-scoop"]);
            assert_eq!(target.path, root.join("apps/krita/5.3/bin/krita.exe"));
            for id in ["other", "krita --global", "../krita", "*"] {
                assert!(plan(root, id, "5.3").is_err());
            }
            assert!(plan(root, "krita", "5.4").is_err());
        }

        #[test]
        fn updates_only_an_existing_extras_installation() {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path();
            let bucket = root.join("buckets/extras/bucket");
            let current = root.join("apps/blender/current");
            fs::create_dir_all(&bucket).unwrap();
            fs::create_dir_all(&current).unwrap();
            fs::write(bucket.join("blender.json"), r#"{"version":"5.1"}"#).unwrap();
            assert_eq!(info(root)["packages"]["blender"]["installed"], true);
            assert!(plan(root, "blender", "5.1").is_err());
            fs::write(current.join("install.json"), r#"{"bucket":"extras"}"#).unwrap();
            assert_eq!(
                plan(root, "blender", "5.1").unwrap().0,
                ["update", "blender"]
            );
            fs::write(current.join("scoop-install.json"), r#"{"bucket":"custom"}"#).unwrap();
            assert!(plan(root, "blender", "5.1").is_err());
        }
    }
}
