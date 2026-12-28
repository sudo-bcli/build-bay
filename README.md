# Build Bay

[简体中文](#简体中文) · [English](#english)　|　[下载 Windows x64 ZIP · v0.3.1](https://github.com/sudo-bcli/build-bay/releases/download/v0.3.1/BuildBay-0.3.1-windows-x64.zip) · [中文文档](https://sudo-bcli.github.io/build-bay/) · [English docs](https://sudo-bcli.github.io/build-bay/en/)

## 简体中文

Build Bay 是本地软件和游戏的版本管理器。你可以用旧版 Godot 继续维护项目，换到新版试用新功能，也可以在同一个启动器里管理 Blender、Krita 和自己游戏的多个构建。本地启动无需联网或登录。

### 在 Windows 上开始使用

1. 从 [v0.3.1 发布页](https://github.com/sudo-bcli/build-bay/releases/tag/v0.3.1) 下载 Windows x64 便携包。`BuildBay.exe` 尚无 Windows 代码签名。在下载目录运行 `Get-FileHash .\BuildBay-0.3.1-windows-x64.zip`，与 [SHA256SUMS.txt](https://github.com/sudo-bcli/build-bay/releases/download/v0.3.1/SHA256SUMS.txt) 核对。
2. 将 ZIP 完整解压到可写目录，让 `WebView2Loader.dll` 和 `BuildBay.exe` 保留在同一目录。确认系统已安装 Microsoft Edge WebView2 Runtime，双击 `BuildBay.exe`。
3. 选择左侧的软件。已有安装时，点「添加本地版本」或「添加版本」，选择启动程序，填写版本名。需要下载时，打开「在线版本」，核对来源、版本和文件后确认安装。
4. 在「本地版本」点选版本，或用「启动」右侧的下拉菜单切换，再点「启动」。若只想临时运行另一版，打开该行的「更多操作 → 启动此版本」。

Windows x64 已实机测试。macOS 和 Linux 已有平台适配和手动 CI 检查流程，尚未真机验证。便携包可移动，软件库和下载内容仍在当前用户的数据目录中。

#### 切换界面语言和外观

打开左下角的「设置」（Settings）。界面语言和外观默认都跟随系统，可单独更改。

- 「界面语言」（Language）下拉框可选「跟随系统」、简体中文或 English。跟随系统时，中文系统显示简体中文，其他系统显示英文。
- 「外观」（Appearance）可选「跟随系统」、「浅色」或「深色」。

更改即时生效，保存在本机，不会写入导出的软件配置。

### 更新 Build Bay

**还在用 0.3.0 或更早版本？** 请先退出旧版，按上面的步骤手动下载一次，将 ZIP 完整解压到你有写入权限的新目录。用同一 Windows 账户启动新版，即可继续使用原来的软件库和设置。

从 0.3.1 起，Build Bay 默认在启动时和运行期间每 6 小时通过 GitHub Releases 检查自身更新。在「设置」中可单独关闭「自动检查 Build Bay 更新」，也可点 Build Bay 版本号旁的「检查更新」手动检查。左下角「检查更新」会同时检查 Build Bay 和软件库里的应用。

- 看到新版提示后，可查看「发行说明」或点「稍后提醒」。Windows x64 便携版点「立即更新并重启」后才会下载。其他平台只提供提醒和发布页链接。
- Build Bay 验证更新清单的 Ed25519 签名和 ZIP 的 SHA-256 后，只替换当前目录里的 `BuildBay.exe` 和 `WebView2Loader.dll`，然后重新启动。替换或启动失败时会尝试恢复旧版。若目录不可写或更新失败，可按[更新指南](https://sudo-bcli.github.io/build-bay/#self-update)手动升级。

### 管理软件库

- **添加软件**。按 `Ctrl+K` 搜索。找不到时点「添加软件」，可先只填名称，也可同时登记版本和启动程序的绝对路径。Windows 选择 `.exe`，macOS 选择 `.app`，Linux 选择有执行权限的文件。
- **重新扫描**。在 Windows 上首次打开时，Build Bay 会读取 Scoop 用户目录中的三款预设软件，跳过 `current` 别名。用「重新扫描」补充遗漏的版本。扫描会保留失效记录，路径变更后可用「更多操作 → 编辑版本」修正。
- **定制和移除**。在「软件设置」里更改名称、简介、封面或导出配置。只想管理自己的游戏时，可先导出需要保留的配置，再移除其他条目。「解除关联」和「从软件库移除」会保留磁盘文件。「设置 → 恢复内置软件」可补回缺少的预设。

### 下载来源与新版提醒

「在线版本」按软件记住所选来源，切换来源会保留现有安装。默认的「官网直下」无需 Scoop。列表只显示能找到匹配包和 SHA-256 的近期版本，其他版本可手动添加。

| 软件 | 官网版本范围 | 软件包 |
| --- | --- | --- |
| Blender | [官方目录](https://download.blender.org/release/) 最近三个系列各取最新匹配补丁，Intel Mac 限 4.5 系列 | Windows ZIP、macOS DMG、Linux x64 tar.xz |
| Krita | [KDE 稳定版](https://download.kde.org/stable/krita/) 最近三个大版本各取最新稳定版 | Windows x64 ZIP、macOS DMG、Linux x64 AppImage |
| Godot | [GitHub Releases](https://github.com/godotengine/godot/releases) 最近八条发布中的标准稳定版 | 按平台和架构匹配 ZIP |

- **安装或下载**。确认后，Build Bay 会校验并隔离解压 Windows 和 Linux 的托管 ZIP，登记并选中新版本，等待你手动启动。Linux 只给指定入口设置执行权限。macOS 安装包及 Linux tar.xz、AppImage 需选择保存位置，校验后自行安装，再用「添加版本」登记。仅在确认来源可信后赋予 AppImage 执行权限。暂未接入 Linux ARM64 的 Blender 和 Krita、Windows ARM64 的 Krita。
- **Scoop（仅 Windows）**。三款内置软件可使用本机 Extras 清单，需自行安装 Scoop 并添加 Extras。扫描目录为 `%SCOOP%\apps`，默认 `%USERPROFILE%\scoop\apps`。「刷新」只重读本地清单，可能落后于官网。切换本地版本会保留 Scoop 的 `current` 和系统 `PATH`。**确认调用 Scoop 安装或更新后，Scoop 可能刷新清单、更改 `current`、命令和快捷方式。** 非 Extras 的现有安装请沿用原来源管理。Build Bay 遵守本机 PowerShell 执行策略。
- **检查更新**。默认在启动后及运行期间每 6 小时检查已有本地版本的软件。看到橙色「有新版」时，点封面下的横幅查看。左下角「检查更新」显示总数、版本和失败状态。可在「设置」关闭「自动检查已安装软件更新」并保留手动检查，退出后检查停止。检查只提示，不会安装、启动或切换版本。
- **判断规则**。按数字段比较本地最高可识别版本和所选来源的最高稳定版，例如 `1.10` 高于 `1.9`。支持 `v` 前缀、四段版本号和常见预发布后缀。选用旧版本身不会触发提示。只有 `nightly` 等无法比较的标签时不提示。

从 0.1.0 升级会保留软件库和当前选择。未修改的内置源迁移到官网模式，改过的源保留在「自定义」中。

### 导入自己的软件或游戏

将以下路径替换为本机路径，保存为 JSON，再点「导入配置 → 确认导入」。一个文件只放一个软件对象，最多 2 MiB。已有 ID 不会被覆盖。导出的配置可能含本机路径和脚本，分享前请检查。

```json
{
  "id": "my-game",
  "name": "My Game",
  "versions": [{ "version": "0.1.0", "path": "D:/Builds/0.1.0/My Game.exe" }]
}
```

ID 和版本名最长 64 个字符，以英文字母或数字开头，另可用 `. _ + -`，不能以点结尾。重复检查忽略大小写。可选字段有 `description`、`selected`、`cover`（`explorer`、`fox`、`knight`）和 `scan`（`package`、`executable`）。含 `scan` 的条目可在 Windows 上重新扫描 Scoop。列表按名称中的数字排序，未实现完整的 SemVer 优先级。

- [独立游戏示例](examples/island.json) 含两个本地版本。可直接修改路径或在导入后用「编辑版本」指定实际 EXE，无需服务器。
- [Ref Raven 示例](docs/ref-raven.json) 使用已发布的 Windows x64 ZIP 演示内嵌版本源。导入后打开「在线版本」即可看到 0.1.0，读取列表无需联网。
- [Godot 历史版示例](examples/godot-history.json) 使用独立 ID 和安装目录。打开「在线版本」会从最近八条发布中筛选带 SHA-256 的 Windows x64 稳定版。
- [内置预设](src/catalog.json) 是扫描规则数组，导入时取其中单个对象。预设首次保存后，修改源码不会覆盖已有定制。官网解析见 [official.ts](src/official.ts)。

### 自定义版本源与脚本

在「软件设置 → 版本源与脚本」选择「远程 JSON（HTTPS）」或「内嵌 JSON」。在配置文件中对应 `source.url` 和 `source.data`，两者选一。无脚本时，数据直接使用版本对象数组。内嵌输入框只填数组，完整软件对象用于「导入配置」。

| 字段 | 填写内容 |
| --- | --- |
| `version` | 唯一版本名 |
| `url` | 不含账户密码的 HTTPS 安装包地址 |
| `sha256` | 文件的 64 位十六进制 SHA-256，可用 PowerShell 的 `Get-FileHash` 获取 |
| `executable` | ZIP 内的相对启动路径，包含包内顶层目录。仅下载的安装包可留空 |

如果上游数据包含 `builds` 数组，且 Windows ZIP 的根目录里有 `MyGame.exe`，可将以下同步函数粘贴到脚本框。点「测试解析」查看结果，再点「保存设置」。

```js
function getVersions(data) {
  return data.builds.filter(item => item.platform === 'win64').map(item => ({
    version: item.tag,
    url: item.zip,
    sha256: item.checksum,
    executable: 'MyGame.exe'
  }))
}
```

导入时不运行脚本。「测试解析」和「在线版本」可手动读取来源并运行脚本。要参与批量和后台检查，需先登记本地版本，并在软件设置中自行勾选「允许后台读取此自定义源并运行脚本」。导入配置无法授予这项权限。

`source.script` 保存脚本文本。每次运行都在独立 QuickJS 上下文中处理输入 JSON，无法访问 DOM、Tauri、Node.js、网络或文件系统。脚本上限 64 KiB，输入和输出各 2 MiB，最多返回 200 项。内存上限 24 MiB，运行时间约 250 ms。脚本在界面线程执行，复杂计算可能造成短暂停顿。

### 排错、备份和限制

| 遇到的问题 | 处理方法 |
| --- | --- |
| 无法启动 | 检查 WebView2 Runtime 和同目录的 DLL。若某个版本启动失败，检查启动路径，必要时编辑或重新扫描。 |
| 检查失败或没有匹配版本 | 查看「在线版本」的来源和错误。上游格式、访问频率限制及包名可能变化。检查失败后仍可启动本地程序，本次会话会标注并保留同一来源上次成功的列表。 |
| 目标已存在或下载中断 | 解除关联后可从原目录重新添加程序。安装不会覆盖已有目录。一次安装一个版本，完成前请勿关闭客户端，中断后需重新下载。 |
| 迁移或备份 | 在「设置」查看软件库目录，Windows 默认为 `%LOCALAPPDATA%\studio.bcli.buildbay`。关闭客户端后备份 `library.json` 和 `packages`，前者保存版本和选择，后者按软件 ID 和版本存放托管安装。外部安装另行备份。避免多实例同时编辑。 |

托管安装使用 HTTPS 和 SHA-256，支持 ZIP 的存储及 Deflate 压缩。下载上限 4 GiB，解压上限 16 GiB，最多 10 万项。拒绝路径穿越、链接和特殊文件。校验值能确认文件与清单一致，仍须核实发布者和清单来源。

0.3.1 暂无断点续传、卸载文件、增量更新、任意前端插件、独立品牌打包、支付或 DRM。封面是为本项目生成的原创插图，Windows 应用图标从本机 EXE 读取。第三方名称和图标归各自权利人所有。

### 本地开发

安装 Node.js 22.12+ 和 npm、Rust stable 及 [Tauri 构建依赖](https://v2.tauri.app/start/prerequisites/)。Windows 推荐 MSVC。Windows x64 便携包也已用 Rust GNU 和 MinGW-w64 验证，GNU 构建请将目标目录放在无空格路径下。

```powershell
npm ci
npm run tauri dev
```

仅启动 Vite 无法访问本地软件库。以下命令检查类型、运行测试，并将前端嵌入发布构建。

```powershell
npm run build
npm test
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml --locked --features custom-protocol
cargo build --manifest-path src-tauri/Cargo.toml --release --features custom-protocol --locked
```

产物位于 `src-tauri/target/release` 或自定义 `CARGO_TARGET_DIR` 下的 `release` 目录。如有 `WebView2Loader.dll` 请随程序一起复制。[Desktop checks](.github/workflows/desktop.yml) 需手动触发，在 Windows、macOS 和 Linux 上运行测试和编译，不自动发布。另见 [Tauri 构建流程](https://v2.tauri.app/distribute/pipelines/github/)。

[开发路线](PLAN.md) · [协作约定](AGENTS.md) · [English](#english)

## English

Build Bay manages local versions of software and games. Keep an older Godot release for an existing project, try new features in another, and launch Blender, Krita or your own game builds from the same library. Local launches work offline without an account.

[Download v0.3.1 for Windows x64](https://github.com/sudo-bcli/build-bay/releases/download/v0.3.1/BuildBay-0.3.1-windows-x64.zip) · [Documentation](https://sudo-bcli.github.io/build-bay/en/) · [简体中文](#简体中文)

### Get started on Windows

1. Download the portable ZIP from the [v0.3.1 release](https://github.com/sudo-bcli/build-bay/releases/tag/v0.3.1). `BuildBay.exe` has no Windows code signature. In the download folder, run `Get-FileHash .\BuildBay-0.3.1-windows-x64.zip` in PowerShell and compare the result with [SHA256SUMS.txt](https://github.com/sudo-bcli/build-bay/releases/download/v0.3.1/SHA256SUMS.txt).
2. Extract the entire ZIP into a writable folder. Keep `WebView2Loader.dll` next to `BuildBay.exe`. Make sure the Microsoft Edge WebView2 Runtime is installed, then double-click `BuildBay.exe`.
3. Pick an app in the sidebar. To register an existing installation, choose **Add local version** or **Add version**, select its executable and enter a version name. To download a build, open **Online versions** and review the source, version and file before confirming.
4. Select a release under **Local versions** or use the drop-down beside **Launch**. Click **Launch** to run it. To launch another version once without changing your selection, open its row menu and choose **Launch this version**.

Windows x64 has been tested on hardware. macOS and Linux have platform support and a manually triggered CI workflow, but still need testing on hardware. You can move the portable folder. The library and downloads stay in your user data directory.

#### Change the language and appearance

Open **Settings** (设置) in the lower left. Language and appearance both default to **System**. You can change them independently.

- **Language** (界面语言) offers **System**, **简体中文** and **English**. System uses Simplified Chinese on Chinese-language systems and English elsewhere.
- **Appearance** (外观) offers **System**, **Light** and **Dark**.

Changes take effect immediately. Build Bay saves them on this device and leaves them out of exported app profiles.

### Update Build Bay

**Using 0.3.0 or earlier?** Quit the old version and download the ZIP manually once. Extract it into a new writable folder as described above. Launch the new copy under the same Windows account to keep your library and settings.

Starting with 0.3.1, Build Bay checks GitHub Releases for its own updates at startup and every six hours while running. In **Settings**, turn off **Check Build Bay automatically** to disable just these checks. To check manually, click **Check for updates** next to the Build Bay version number. **Check for updates** in the lower left checks both.

- When a new version is available, choose **Release notes** or **Later**. The Windows x64 portable app downloads the update only when you choose **Update and restart**. Other platforms offer notifications and a link to the release page.
- Build Bay verifies the update manifest’s Ed25519 signature and the ZIP’s SHA-256 digest, replaces only `BuildBay.exe` and `WebView2Loader.dll` in the current folder, then restarts. If replacement or startup fails, it tries to restore the previous version. For read-only folders or failed updates, see the [manual upgrade steps](https://sudo-bcli.github.io/build-bay/en/#self-update).

### Manage your library

- **Add an app.** Press `Ctrl+K` to search. Use **Add software** to enter just a name, or include a version and an absolute path. Pick an `.exe` on Windows, an `.app` on macOS or an executable file on Linux.
- **Rescan.** On first launch, Build Bay checks the Windows user’s Scoop directory for the three built-in apps, skipping the `current` alias. Use **Rescan** to find additional versions. Scanning keeps old entries. If a file moved, use **Edit version** in the row menu to update its path.
- **Customize or remove entries.** Open **App settings** to edit the name, description and cover or export a profile. To keep only your game, export any profiles you want to retain and remove the other entries. Unlinking a version or removing an app leaves the files on disk. Use **Settings → Restore built-in apps** to bring back missing presets.

### Downloads and update notices

Build Bay remembers the source you choose for each app under Online versions. Switching sources leaves installed versions intact. The default **Official** source works without Scoop. The list shows recent matching packages with SHA-256 checksums. You can add other versions manually.

| App | Releases checked | Packages |
| --- | --- | --- |
| Blender | Latest matching patch in each of the three most recent [official series](https://download.blender.org/release/), limited to 4.5 on Intel Macs | Windows ZIP, macOS DMG, Linux x64 tar.xz |
| Krita | Latest stable release in each of the three most recent major versions in the [KDE directory](https://download.kde.org/stable/krita/) | Windows x64 ZIP, macOS DMG, Linux x64 AppImage |
| Godot | Standard stable builds among the eight most recent [GitHub releases](https://github.com/godotengine/godot/releases) | ZIP matched to platform and architecture |

- **Install or download.** After confirmation, Build Bay verifies managed Windows and Linux ZIPs, extracts them in a staging directory, registers the new version and selects it. Launch it when ready. On Linux, only the designated executable receives execute permission. For macOS packages and Linux tar.xz or AppImage files, choose a save location. After verification, install manually and add the version to the library. Only grant execute permission to an AppImage you trust. Direct downloads are unavailable for Blender and Krita on Linux ARM64 and Krita on Windows ARM64.
- **Scoop on Windows.** Install Scoop and add the Extras bucket yourself to use its local manifests for the three built-in apps. The scan path is `%SCOOP%\apps`, defaulting to `%USERPROFILE%\scoop\apps`. Refresh rereads the local manifest, which can lag behind the official site. Selecting a local build leaves Scoop’s `current` alias and system `PATH` unchanged. **Confirming a Scoop install or update may refresh manifests and change `current`, commands or shortcuts.** Manage installations from other buckets through their original source. Build Bay respects your PowerShell execution policy.
- **Check for updates.** By default, Build Bay checks apps with registered local versions at startup and every six hours while running. An orange **Update** badge marks an available update. Click the banner below the cover for details. **Check for updates** in the lower left shows the count, versions and errors. Turn off **Check installed apps automatically** in **Settings** to keep only manual checks for those apps. Checks stop on exit and never install, launch or switch versions.
- **Version comparison.** Build Bay compares the highest recognizable local version with the highest stable version from the selected source, so `1.10` ranks above `1.9`. It recognizes a leading `v`, four-part versions and common prerelease suffixes. Selecting an older build alone won’t trigger an alert. Labels like `nightly` alone cannot be compared.

Upgrading from 0.1.0 keeps your library and selected versions. Untouched built-in sources switch to direct downloads. Edited sources remain available under Custom.

### Import an app or game

Replace the example path with your own, save the following as JSON and select **Import profile → Import**. Each file contains one app object, up to 2 MiB. Duplicate IDs cannot overwrite existing entries. Check exported profiles for local paths and scripts before sharing.

```json
{
  "id": "my-game",
  "name": "My Game",
  "versions": [{ "version": "0.1.0", "path": "D:/Builds/0.1.0/My Game.exe" }]
}
```

IDs and version names start with an ASCII letter or digit, allow `. _ + -` and have a 64-character limit. They cannot end in a period. Duplicate checks ignore case. Optional fields include `description`, `selected`, `cover` (`explorer`, `fox` or `knight`) and `scan` (`package` and `executable`). Profiles with `scan` can rescan Scoop on Windows. The list sorts numbers within names and does not implement full SemVer precedence.

- The [local game example](examples/island.json) includes two versions. Edit the paths or select the actual executables through Edit version after import. No server is required.
- The [Ref Raven example](docs/ref-raven.json) points to a published Windows x64 ZIP. Import it and open Online versions to see 0.1.0. The inline listing works offline.
- The [Godot history example](examples/godot-history.json) uses its own ID and installation directory. Opening Online versions filters the eight most recent releases for Windows x64 stable builds with SHA-256 digests.
- The [built-in presets](src/catalog.json) form an array of scan rules. Import one object at a time. Once saved, your customizations survive changes to the source presets. See [official.ts](src/official.ts) for the official download logic.

### Custom sources and scripts

In **App settings → Sources and scripts**, choose **Remote JSON (HTTPS)** or **Inline JSON**. In a profile, set exactly one of `source.url` and `source.data`. Without a script, the source must supply an array of version objects. Paste just the array into the Inline JSON field. Use Import profile for the full app object.

| Field | Value |
| --- | --- |
| `version` | Unique version name |
| `url` | HTTPS package URL without embedded credentials |
| `sha256` | File SHA-256 as 64 hexadecimal characters, available through PowerShell’s `Get-FileHash` |
| `executable` | Relative path inside a managed ZIP, including any top-level folder. May be empty for download-only packages. |

If the feed has a `builds` array and the Windows ZIP contains `MyGame.exe` at its root, paste this synchronous function into the script editor. Click **Test parsing**, check the result and choose **Save settings**.

```js
function getVersions(data) {
  return data.builds.filter(item => item.platform === 'win64').map(item => ({
    version: item.tag,
    url: item.zip,
    sha256: item.checksum,
    executable: 'MyGame.exe'
  }))
}
```

Importing a profile does not run its script. Test parsing and Online versions can read a source and run its script on demand. For bulk and background checks, register a local version and enable **Allow background checks and scripts for this source** in App settings. Imported profiles cannot grant this permission.

`source.script` stores plain text. Each run processes the input JSON in a fresh QuickJS context without access to the DOM, Tauri, Node.js, networking or the file system. Scripts are limited to 64 KiB, input and output to 2 MiB each, and results to 200 entries. Each run has 24 MiB of memory and about 250 ms. Complex scripts may briefly pause the interface because they run on the UI thread.

### Troubleshooting, backups and limits

| Problem | What to do |
| --- | --- |
| Launch fails | Check the WebView2 Runtime and the DLL next to the launcher. If a specific build fails, check its executable path, edit it or rescan. |
| A check fails or no version matches | Review the source and error under Online versions. Upstream formats, rate limits and package names can change. Local launches still work. The last successful list for that source stays marked as a previous result for the current session. |
| The destination exists or a download stopped | If you unlinked a build, add its executable from the original folder. Installation will not overwrite that folder. Install one version at a time and keep the launcher open until it finishes. Restart interrupted downloads from the beginning. |
| Moving or backing up your library | Find the library folder under Settings. On Windows it defaults to `%LOCALAPPDATA%\studio.bcli.buildbay`. Close the app, then back up `library.json` for versions and selections and `packages` for managed installations grouped by app ID and version. Back up external installations separately. Avoid editing the library in multiple instances. |

Managed installations use HTTPS and SHA-256. ZIP entries may be stored or compressed with Deflate. Downloads are capped at 4 GiB, extracted data at 16 GiB and archive entries at 100,000. Build Bay rejects path traversal, links and special files. A checksum confirms a match with the manifest. Verify that you trust both the publisher and the manifest source.

Version 0.3.1 does not support resumable downloads, file removal, incremental updates, arbitrary frontend plugins, custom-branded builds, payments or DRM. Cover illustrations were generated for this project. Windows app icons come from local EXE files. Third-party names and icons belong to their respective owners.

### Local development

Install Node.js 22.12+ and npm, stable Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). MSVC is recommended on Windows. The portable Windows x64 build was also tested with Rust GNU and MinGW-w64. Keep the GNU target directory in a path without spaces.

```powershell
npm ci
npm run tauri dev
```

Vite alone cannot access the local library. Run these commands to check types, run tests and embed the frontend into the release build.

```powershell
npm run build
npm test
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml --locked --features custom-protocol
cargo build --manifest-path src-tauri/Cargo.toml --release --features custom-protocol --locked
```

Look for the executable in `src-tauri/target/release` or the `release` directory under your custom `CARGO_TARGET_DIR`. Include `WebView2Loader.dll` if present. The manual [Desktop checks](.github/workflows/desktop.yml) workflow runs tests and builds on Windows, macOS and Linux without publishing. See the [Tauri build guide](https://v2.tauri.app/distribute/pipelines/github/).

[Roadmap](PLAN.md) · [Contributor notes](AGENTS.md) · [简体中文](#简体中文)
