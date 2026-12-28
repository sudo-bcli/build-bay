//! The launcher only hands registered, absolute local paths to the operating system.

use crate::library::exe_path;
use std::{
    path::{Path, PathBuf},
    process::Command,
};

pub async fn pick_executable(english: bool) -> Option<PathBuf> {
    let picker = rfd::AsyncFileDialog::new().set_title(if english {
        "Choose executable"
    } else {
        "选择启动程序"
    });
    #[cfg(windows)]
    let picker = picker.add_filter(
        if english {
            "Windows application"
        } else {
            "Windows 应用程序"
        },
        &["exe"],
    );
    #[cfg(target_os = "macos")]
    let picker = picker.add_filter(
        if english {
            "macOS application"
        } else {
            "macOS 应用程序"
        },
        &["app"],
    );
    picker.pick_file().await.map(|f| f.path().to_owned())
}

pub fn exists(path: &Path) -> bool {
    if !exe_path(path) {
        return false;
    }
    #[cfg(target_os = "macos")]
    return path.is_dir() && path.join("Contents/Info.plist").is_file();
    #[cfg(not(target_os = "macos"))]
    path.is_file()
}

fn folder_command(dir: &Path) -> Result<Command, String> {
    #[cfg(windows)]
    let mut command = {
        let root = std::env::var_os("SystemRoot").ok_or("缺少 Windows 系统目录")?;
        Command::new(PathBuf::from(root).join("explorer.exe"))
    };
    #[cfg(target_os = "macos")]
    let mut command = Command::new("/usr/bin/open");
    #[cfg(not(any(windows, target_os = "macos")))]
    let mut command = Command::new("xdg-open");
    command.arg(dir);
    Ok(command)
}

fn launch_command(path: &Path) -> Result<Command, String> {
    #[cfg(target_os = "macos")]
    {
        // Ask Launch Services for this exact app, even if another build is running.
        let mut command = Command::new("/usr/bin/open");
        command.arg("-n").arg(path);
        Ok(command)
    }
    #[cfg(not(target_os = "macos"))]
    {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let meta = path
                .metadata()
                .map_err(|e| format!("无法读取启动程序：{e}"))?;
            if meta.permissions().mode() & 0o111 == 0 {
                return Err("启动文件没有执行权限，请确认来源可信后在文件属性中允许执行".into());
            }
        }
        let mut command = Command::new(path);
        command.current_dir(path.parent().ok_or("找不到安装目录")?);
        Ok(command)
    }
}

pub fn activate(path: &Path, folder: bool) -> Result<(), String> {
    if !exists(path) {
        return Err("找不到启动程序，请修改路径或重新扫描".into());
    }
    let mut command = if folder {
        folder_command(path.parent().ok_or("找不到安装目录")?)?
    } else {
        launch_command(path)?
    };
    let child = command.spawn().map_err(|e| format!("无法打开：{e}"))?;
    // Reap Unix child processes without blocking the UI or waiting at launcher exit.
    #[cfg(unix)]
    std::thread::spawn(move || {
        let mut child = child;
        let _ = child.wait();
    });
    #[cfg(not(unix))]
    drop(child);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn rejects_missing_paths_and_directories() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("Missing.exe");
        assert!(!exists(&path));
        assert!(activate(&path, false).is_err());
        assert!(!exists(dir.path()));
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn local_launch_uses_literal_path_and_own_directory() {
        let dir = tempfile::tempdir().unwrap();
        let name = if cfg!(windows) {
            "应用 & test.exe"
        } else {
            "应用 & test"
        };
        let path = dir.path().join(name);
        fs::write(&path, []).unwrap();
        assert!(exists(&path));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert!(launch_command(&path).is_err());
            fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
        }
        let cmd = launch_command(&path).unwrap();
        assert_eq!(cmd.get_program(), path.as_os_str());
        assert_eq!(cmd.get_current_dir(), Some(dir.path()));
        assert_eq!(cmd.get_args().len(), 0);
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_requires_an_application_bundle() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("演示 Game.app");
        fs::create_dir_all(path.join("Contents")).unwrap();
        assert!(!exists(&path));
        fs::write(path.join("Contents/Info.plist"), []).unwrap();
        assert!(exists(&path));
        let cmd = launch_command(&path).unwrap();
        assert_eq!(cmd.get_args().last(), Some(path.as_os_str()));
    }
}
