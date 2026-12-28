#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod installer;
mod library;
mod platform;
mod scoop;
mod self_feed;
mod self_update;

use library::{Library, Result};
use std::{fs, path::PathBuf, time::Duration};
use tauri::{AppHandle, Manager};

// Only the host chooses where profiles and managed packages live.
fn root(app: &AppHandle) -> Result<PathBuf> {
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}

#[tauri::command]
fn load_library(app: AppHandle) -> Result<Option<Library>> {
    Library::load(&root(&app)?)
}

#[tauri::command]
fn save_library(app: AppHandle, library: Library) -> Result<()> {
    library.save(&root(&app)?)
}

#[tauri::command]
fn library_folder(app: AppHandle) -> Result<PathBuf> {
    root(&app)
}

#[tauri::command]
async fn pick_executable(english: bool) -> Option<PathBuf> {
    platform::pick_executable(english).await
}

#[tauri::command]
fn system_language() -> Option<String> {
    sys_locale::get_locale()
}

#[tauri::command]
fn system_info() -> serde_json::Value {
    serde_json::json!({"os":std::env::consts::OS, "arch":std::env::consts::ARCH})
}

#[tauri::command]
async fn download_file(
    app: AppHandle,
    url: String,
    sha256: String,
    english: bool,
) -> Result<Option<PathBuf>> {
    installer::download_file(&app, &url, &sha256, english).await
}

#[tauri::command]
async fn export_profile(profile: library::Profile, english: bool) -> Result<bool> {
    if !library::component(&profile.id) {
        return Err("无效的软件 ID".into());
    }
    let picked = rfd::AsyncFileDialog::new()
        .set_title(if english {
            "Export app profile"
        } else {
            "导出软件配置"
        })
        .add_filter(
            if english {
                "Build Bay profile"
            } else {
                "Build Bay 配置"
            },
            &["json"],
        )
        .set_file_name(format!("{}.json", profile.id))
        .save_file()
        .await;
    let Some(file) = picked else { return Ok(false) };
    if !file
        .path()
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err("请选择 .json 文件".into());
    }
    if file
        .path()
        .file_name()
        .is_some_and(|name| name.eq_ignore_ascii_case("library.json"))
    {
        return Err("请勿使用软件库保留文件名 library.json".into());
    }
    fs::write(
        file.path(),
        serde_json::to_vec_pretty(&profile).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(true)
}

fn registered(app: &AppHandle, id: &str, version: &str) -> Result<PathBuf> {
    let lib = load_library(app.clone())?.ok_or("未初始化软件库")?;
    let path = &lib.version(id, version)?.path;
    if !platform::exists(path) {
        return Err("找不到启动程序，请修改路径或重新扫描".into());
    }
    Ok(path.clone())
}

#[tauri::command]
fn activate(app: AppHandle, id: String, version: String, folder: bool) -> Result<()> {
    let path = registered(&app, &id, &version)?;
    platform::activate(&path, folder)
}

#[tauri::command]
async fn app_icon(app: AppHandle, id: String, version: String) -> Result<serde_json::Value> {
    let path = registered(&app, &id, &version)?;
    tauri::async_runtime::spawn_blocking(move || {
        let icon = file_icon_provider::get_file_icon(path, 64).map_err(|e| e.to_string())?;
        Ok(serde_json::json!({"pixels":icon.pixels, "width":icon.width,"height":icon.height}))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_feed(url: String) -> Result<String> {
    let url = reqwest::Url::parse(&url).map_err(|_| "版本源地址无效")?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return Err("请输入不含登录信息的 HTTPS URL".into());
    }
    let network = |e: reqwest::Error| format!("读取版本源失败：{}", e.without_url());
    let mut response = reqwest::Client::builder()
        .https_only(true)
        .timeout(Duration::from_secs(25))
        .user_agent(concat!("BuildBay/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(network)?
        .get(url)
        .send()
        .await
        .map_err(network)?
        .error_for_status()
        .map_err(network)?;
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network)? {
        if data.len() + chunk.len() > 2 * 1024 * 1024 {
            return Err("版本清单超过 2 MiB".into());
        }
        data.extend_from_slice(&chunk);
    }
    String::from_utf8(data).map_err(|_| "版本清单必须为 UTF-8".into())
}

#[derive(serde::Deserialize)]
struct Release {
    version: String,
    url: String,
    sha256: String,
    executable: String,
}

#[tauri::command]
async fn install_version(app: AppHandle, id: String, release: Release) -> Result<library::Version> {
    let lib = load_library(app.clone())?.ok_or("未初始化软件库")?;
    let profile = lib.apps.iter().find(|a| a.id == id).ok_or("找不到软件")?;
    if !library::component(&release.version)
        || profile
            .versions
            .iter()
            .any(|v| v.version.eq_ignore_ascii_case(&release.version))
    {
        return Err("版本名称无效或已存在".into());
    }
    let path = installer::install(
        &app,
        &root(&app)?.join("packages"),
        &id,
        &release.version,
        &release.url,
        &release.sha256,
        &release.executable,
    )
    .await?;
    Ok(library::Version {
        version: release.version,
        path,
        origin: "BuildBay".into(),
    })
}

fn main() {
    #[cfg(all(windows, target_arch = "x86_64"))]
    if self_update::worker() {
        return;
    }
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            self_update::check_self_update,
            self_update::open_self_release,
            self_update::install_self_update,
            self_update::confirm_self_update,
            system_info,
            system_language,
            download_file,
            scoop::scoop_info,
            scoop::scoop_install,
            load_library,
            save_library,
            library_folder,
            library::scan_versions,
            pick_executable,
            export_profile,
            activate,
            app_icon,
            fetch_feed,
            install_version
        ])
        .run(tauri::generate_context!())
        .expect("BuildBay 启动失败");
}
