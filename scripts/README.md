# Build Bay release signing

## 发布 Windows x64 便携版

1. 同步 package.json、package-lock.json、Cargo.toml、Cargo.lock 和 tauri.conf.json 的版本。构建并测试正式客户端。按 README 中的目录结构准备 `BuildBay-X.Y.Z-windows-x64.zip`。压缩包根目录必须是 `BuildBay-X.Y.Z-windows-x64/`，其中须有 `BuildBay.exe` 和 `WebView2Loader.dll`。制作 SHA256SUMS.txt，签名后不要再更改 ZIP。
2. 在仓库根目录用发布账户运行下方 PowerShell 7 命令。需要 Node.js 22 或更高版本。保留用于打包的 Cargo 目标目录。签名工具只在指定目录新建 `buildbay-update.json`，不上传文件。
3. 创建对应版本的 GitHub Release 草稿，附上 ZIP、SHA256SUMS.txt 和 buildbay-update.json。确认三者正确后，再将稳定版发布为 Latest。发布后运行下方最后一项测试，核实公开下载路径和签名。预发布版不应设为 Latest。

## Windows x64 release checklist

1. Match the npm, Cargo and Tauri versions, including lockfiles. Build and test the release binary. Place `BuildBay.exe` and `WebView2Loader.dll` inside `BuildBay-X.Y.Z-windows-x64/` at the root of the matching ZIP. Prepare SHA256SUMS.txt and keep the ZIP unchanged after signing.
2. Run these commands from the repository root as the release owner using PowerShell 7 and Node.js 22+. Keep the Cargo target directory that produced the binaries. The signer creates a new manifest without uploading anything.
3. Attach the ZIP, SHA256SUMS.txt and buildbay-update.json to a draft GitHub Release for the corresponding tag. Publish as Latest only after all assets are ready. Run the final test after publishing. Keep prereleases off the stable channel.

```powershell
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$env:BUILDBAY_RELEASE_DIR = (Resolve-Path "artifacts/releases/v$version").Path
./scripts/sign-update.ps1 -Directory $env:BUILDBAY_RELEASE_DIR
cargo test --manifest-path src-tauri/Cargo.toml --locked --release --features custom-protocol -- signed_local_release --ignored

# After publication / 发布后
cargo test --manifest-path src-tauri/Cargo.toml --locked --release --features custom-protocol -- live_latest_release --ignored --nocapture
```

## 密钥与兼容性 / Signing key and compatibility

- 公开信任根为 `src-tauri/update-key.hex`。私钥只保存在发布机的 `%LOCALAPPDATA%\BuildBaySigning\update-key.dpapi`，由当前账户的 Windows DPAPI 保护。常规发布不要执行初始化。更换电脑或重装系统前，须在原账户仍可用时安排安全迁移。丢失原密钥后，旧客户端无法信任新签名，用户需手动升级。严禁提交私钥或在构建日志中输出。
- Clients pin `src-tauri/update-key.hex`. The release owner keeps the private key in the local DPAPI file above. Preserve the signing account and plan secure key migration before changing machines. Do not reinitialize the key for a release. Losing it requires a manual upgrade for clients that trust the original key. Never commit or log a private key.
- The Ed25519 signature covers UTF-8 `BuildBay windows-x64\n{version}\n{size}\n{sha256}\n` with LF delimiters, a stable numeric version without a v prefix, decimal ZIP length and lowercase hex digest. The signed manifest authenticates updates. Windows Authenticode is separate.
- 保留启动确认接口 `confirm_self_update`。新版读入软件库后必须通知旧版更新进程，否则会触发回滚。Keep the startup handshake compatible so the previous updater can confirm that the new version loaded the library.
