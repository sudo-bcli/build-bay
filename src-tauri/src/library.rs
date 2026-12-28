use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

pub type Result<T> = std::result::Result<T, String>;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Version {
    pub version: String,
    pub path: PathBuf,
    pub origin: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub versions: Vec<Version>,
    #[serde(flatten)]
    pub metadata: serde_json::Map<String, Value>,
}

#[derive(Serialize, Deserialize)]
pub struct Library {
    pub schema: u32,
    pub apps: Vec<Profile>,
    pub active: String,
    #[serde(default, rename = "autoCheck", skip_serializing_if = "Option::is_none")]
    pub auto_check: Option<bool>,
}

pub fn component(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.as_bytes()[0].is_ascii_alphanumeric()
        && !s.ends_with('.')
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._+-".contains(&c))
}

pub fn exe_path(p: &Path) -> bool {
    let s = p.to_string_lossy();
    // Keep missing local registrations loadable, e.g. an unmounted game drive.
    // The platform adapter checks the actual file and permissions on launch.
    if !p.is_absolute() || p.file_name().is_none() || s.chars().any(char::is_control) {
        return false;
    }
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        matches!(p.components().next(), Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_)))
            && !s[2..].contains([':', '"'])
            && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe"))
    }
    #[cfg(target_os = "macos")]
    {
        p.extension().is_some_and(|x| x.eq_ignore_ascii_case("app"))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        !s.ends_with('/')
    }
}

impl Library {
    pub fn check(&self) -> Result<()> {
        if self.schema != 1 {
            return Err("不支持的库格式，请保留原始 library.json".into());
        }
        let mut ids = HashSet::new();
        for a in &self.apps {
            if !component(&a.id) || !ids.insert(a.id.to_lowercase()) || a.name.trim().is_empty() {
                return Err("软件 ID 无效、重复或名称为空".into());
            }
            let mut versions = HashSet::new();
            for v in &a.versions {
                if !component(&v.version)
                    || !versions.insert(v.version.to_lowercase())
                    || !exe_path(&v.path)
                {
                    return Err(format!(
                        "{} 的版本重复、格式无效或不是本机启动程序的绝对路径",
                        a.name
                    ));
                }
            }
        }
        if !self.apps.is_empty() && !self.apps.iter().any(|a| a.id == self.active) {
            return Err("当前软件不存在".into());
        }
        Ok(())
    }

    pub fn version(&self, id: &str, version: &str) -> Result<&Version> {
        self.apps
            .iter()
            .find(|a| a.id == id)
            .and_then(|a| a.versions.iter().find(|v| v.version == version))
            .ok_or_else(|| "请先将此版本添加到软件库".into())
    }

    pub fn load(root: &Path) -> Result<Option<Self>> {
        let path = root.join("library.json");
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(format!("无法读取 {}：{e}", path.display())),
        };
        let library: Self = serde_json::from_slice(&bytes)
            .map_err(|e| format!("请检查 {}：{e}", path.display()))?;
        library.check()?;
        Ok(Some(library))
    }

    pub fn save(&self, root: &Path) -> Result<()> {
        self.check()?;
        let data = serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?;
        if data.len() > 16 * 1024 * 1024 {
            return Err("软件库超过 16 MiB，请减小内嵌配置".into());
        }
        fs::create_dir_all(root).map_err(|e| e.to_string())?;
        let mut file = tempfile::NamedTempFile::new_in(root).map_err(|e| e.to_string())?;
        file.write_all(&data)
            .and_then(|_| file.as_file().sync_all())
            .map_err(|e| e.to_string())?;
        file.persist(root.join("library.json"))
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[derive(Deserialize)]
pub struct Scan {
    package: String,
    executable: String,
}

#[cfg(windows)]
fn discover(root: &Path, spec: &Scan) -> Vec<Version> {
    let mut list = Vec::new();
    let Ok(entries) = fs::read_dir(root.join(&spec.package)) else {
        return list;
    };
    for entry in entries.flatten() {
        let version = entry.file_name().to_string_lossy().to_string();
        if version.eq_ignore_ascii_case("current") || !component(&version) {
            continue;
        }
        let path = entry
            .path()
            .join(spec.executable.split(['/', '\\']).collect::<PathBuf>());
        if exe_path(&path) && path.is_file() {
            list.push(Version {
                version,
                path,
                origin: "Scoop".into(),
            });
        }
    }
    list
}

#[tauri::command]
pub fn scan_versions(spec: Scan) -> Result<Vec<Version>> {
    if !component(&spec.package)
        || !spec.executable.to_ascii_lowercase().ends_with(".exe")
        || !spec.executable.split(['/', '\\']).all(component)
    {
        return Err("扫描规则只能使用 Scoop 软件名和相对 EXE 路径".into());
    }
    #[cfg(windows)]
    {
        use std::env;
        let base = env::var_os("SCOOP")
            .map(PathBuf::from)
            .or_else(|| env::var_os("USERPROFILE").map(|d| PathBuf::from(d).join("scoop")));
        Ok(base
            .map(|dir| discover(&dir.join("apps"), &spec))
            .unwrap_or_default())
    }
    #[cfg(not(windows))]
    Ok(Vec::new())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(windows)]
    #[test]
    fn finds_versions_without_current_alias() {
        let root = tempfile::tempdir().unwrap();
        for v in ["1.0", "1.2.1", "current"] {
            let dir = root.path().join("demo").join(v).join("bin");
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("demo.exe"), []).unwrap();
        }
        let versions = discover(
            root.path(),
            &Scan {
                package: "demo".into(),
                executable: "bin/demo.exe".into(),
            },
        );
        assert_eq!(versions.len(), 2);
        assert!(scan_versions(Scan {
            package: "demo".into(),
            executable: "../test.exe".into()
        })
        .is_err());
    }

    #[cfg(not(windows))]
    #[test]
    fn no_scoop_scan_on_other_platforms() {
        let versions = scan_versions(Scan {
            package: "demo".into(),
            executable: "bin/demo.exe".into(),
        })
        .unwrap();
        assert!(versions.is_empty());
    }

    #[test]
    fn library_roundtrip_rejects_duplicate_without_losing_original() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join(if cfg!(windows) {
            "测试 游戏.exe"
        } else if cfg!(target_os = "macos") {
            "测试 游戏.app"
        } else {
            "测试 游戏"
        });
        let mut lib:Library=serde_json::from_value(serde_json::json!({"schema":1,"active":"game","apps":[
            {"id":"game","name":"小岛","selected":"1.2","versions":[{"version":"1.2","path":path,"origin":"Local"}]}
        ]})).unwrap();
        assert_eq!(lib.auto_check, None);
        assert!(serde_json::to_value(&lib)
            .unwrap()
            .get("autoCheck")
            .is_none());
        lib.save(root.path()).unwrap();
        lib.auto_check = Some(false);
        lib.save(root.path()).unwrap();
        lib.apps.push(lib.apps[0].clone());
        assert!(lib.save(root.path()).is_err());
        let saved = Library::load(root.path()).unwrap().unwrap();
        assert_eq!(saved.auto_check, Some(false));
        assert_eq!(saved.version("game", "1.2").unwrap().path, path);
        assert_eq!(saved.apps[0].metadata["selected"], "1.2");
        assert!(!exe_path(Path::new("x.exe")));
        assert!(!exe_path(&root.path().join("bad\nname.exe")));
        #[cfg(any(windows, target_os = "macos"))]
        assert!(!exe_path(&root.path().join("test.bat")));
        #[cfg(target_os = "linux")]
        assert!(exe_path(Path::new("/opt/游戏目录/Krita.AppImage")));
        assert!(!component(".."));
    }
}
