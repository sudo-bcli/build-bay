//! Update the launcher independently of every user-supplied catalog or script.
use crate::self_feed;
use serde::Serialize;
use std::sync::Mutex;

#[cfg(all(windows, target_arch = "x86_64"))]
mod portable;

const CURRENT: &str = env!("CARGO_PKG_VERSION");
static OFFER: Mutex<Option<self_feed::Release>> = Mutex::new(None);

#[derive(Serialize)]
pub struct Offer {
    current: &'static str,
    version: String,
    size: u64,
    portable: bool,
}

#[tauri::command]
pub async fn check_self_update() -> Result<Option<Offer>, String> {
    let release = self_feed::check(CURRENT).await?;
    let offer = release.as_ref().map(|r| Offer {
        current: CURRENT,
        version: r.version.clone(),
        size: r.size,
        #[cfg(all(windows, target_arch = "x86_64"))]
        portable: portable::location().is_ok(),
        #[cfg(not(all(windows, target_arch = "x86_64")))]
        portable: false,
    });
    *OFFER.lock().map_err(|_| "failed")? = release;
    Ok(offer)
}

#[tauri::command]
pub fn open_self_release() -> Result<(), String> {
    let path = OFFER
        .lock()
        .map_err(|_| "failed")?
        .as_ref()
        .map(|r| format!("tag/v{}", r.version))
        .unwrap_or_else(|| "latest".to_owned());
    let url = format!("https://github.com/sudo-bcli/build-bay/releases/{path}");
    // No URL or shell arguments from the WebView.
    #[cfg(windows)]
    let opener = std::path::PathBuf::from(std::env::var_os("SystemRoot").ok_or("failed")?)
        .join("explorer.exe");
    #[cfg(target_os = "macos")]
    let opener = "/usr/bin/open";
    #[cfg(not(any(windows, target_os = "macos")))]
    let opener = "xdg-open";
    std::process::Command::new(opener)
        .arg(url)
        .spawn()
        .map_err(|_| "failed")?;
    Ok(())
}

#[tauri::command]
pub async fn install_self_update(app: tauri::AppHandle, version: String) -> Result<(), String> {
    #[cfg(all(windows, target_arch = "x86_64"))]
    {
        use std::sync::atomic::{AtomicBool, Ordering};
        static ACTIVE: AtomicBool = AtomicBool::new(false);
        let release = OFFER
            .lock()
            .map_err(|_| "failed")?
            .clone()
            .filter(|r| r.version == version)
            .ok_or("changed")?;
        if ACTIVE.swap(true, Ordering::AcqRel) {
            return Err("busy".into());
        }
        let result = portable::prepare(&app, release).await;
        if result.is_ok() {
            app.exit(0);
        } else {
            ACTIVE.store(false, Ordering::Release);
        }
        result
    }
    #[cfg(not(all(windows, target_arch = "x86_64")))]
    {
        let _ = (app, version);
        Err("unsupported".into())
    }
}

// Called only when the webview has loaded the user's library successfully.
#[tauri::command]
pub fn confirm_self_update() -> bool {
    #[cfg(all(windows, target_arch = "x86_64"))]
    {
        portable::confirm()
    }
    #[cfg(not(all(windows, target_arch = "x86_64")))]
    {
        false
    }
}

#[cfg(all(windows, target_arch = "x86_64"))]
pub fn worker() -> bool {
    if std::env::args_os().nth(1).as_deref() != Some(std::ffi::OsStr::new("--buildbay-apply")) {
        return false;
    }
    if portable::apply().is_err() {
        std::process::exit(1);
    }
    true
}
