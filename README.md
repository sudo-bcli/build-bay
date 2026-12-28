# BuildBay

跨平台本地软件与游戏版本管理器。用同一个启动器运行不同版本的 Blender、Krita、Godot 和自己的游戏。首次打开读取本机目录，离线使用无需账户。

## 试用 0.2.0

Windows x64 已实机测试。macOS 与 Linux 已加入平台适配和手动 CI 检查流程，尚未真机验证。使用 Windows 本地便携构建时，解压整个目录，双击 BuildBay.exe。Windows 需要 WebView2 Runtime。GNU 构建附带的 WebView2Loader.dll 须与 EXE 同目录。程序文件可以搬动，软件库和下载文件保存在当前 Windows 用户目录。当前试用包未签名。

1. **本地版本**。Windows 首次启动从 Scoop 用户安装目录读取三款预设软件，略过 current 别名。此后点“重新扫描”补充版本。列表不自动删除失效记录。选中版本后点“启动”，也可通过启动按钮右侧下拉菜单切换。这里只改变 BuildBay 的选择，Scoop 的 current 和系统 PATH 保持原样。
2. **添加自己的软件**。点左侧“添加软件”，填写名称、版本和本机程序的绝对路径。Windows 选择 EXE，macOS 选择 .app，Linux 选择有执行权限的文件。只填名称可先建空条目。点“添加版本”继续登记版本，右侧菜单可编辑路径、单次启动或解除关联。使用 Ctrl K 搜索软件。
3. **定制软件库**。在“软件设置”中改名称、简介、封面，或导出该软件的 JSON。移除不需要的预设可只保留一款游戏。设置中可恢复缺少的预设。移除和解除关联只删除库里的记录。请先备份自定义配置。
4. **在线版本**。选择“官网直下”或 Windows 上的“Scoop”。每款软件独立记住选择。自定义来源在“软件设置 → 版本源与脚本”里配置。切换来源不会修改已有安装。
5. **检查更新**。左侧软件名旁出现橙色“有新版”时，点击封面下的横幅可直接查看。左下角“检查更新”能看到总数、版本和失败状态。检查本身不会安装、启动或切换软件。

### 新版检查规则

默认启动后及运行期间每 6 小时检查已登记的软件。设置里可关闭自动检查，仍可手动检查。仅打开在线页也可单独读取所选来源。自定义源默认不参与批量或后台检查，在软件设置里勾选“允许后台读取此自定义源并运行脚本”即可开启。导入的配置无法替用户授予此权限。

按数字段比较本地最高版本和远端稳定版，例如 1.10 高于 1.9。识别 v 前缀、四段版号及常见预发布后缀。只有 nightly 等无法比较的标签时不提示。选择低版本不会误报。单次检查失败时仍能启动本地软件，本次会话会保留上次成功的同源列表并标注失败。启动器关闭时不在系统后台驻留。

### 官网直下

| 软件 | 来源 | 支持的官方包 |
| --- | --- | --- |
| Blender | [官方目录](https://download.blender.org/release/) 与各版本的 SHA-256 文件 | Windows ZIP、macOS DMG、Linux x64 tar.xz |
| Krita | [KDE 稳定版](https://download.kde.org/stable/krita/) 与配套校验文件 | Windows x64 ZIP、macOS DMG、Linux x64 AppImage |
| Godot | [官方 GitHub Releases](https://github.com/godotengine/godot/releases) 最近 8 条中的稳定版和摘要 | 按平台与架构匹配标准版 ZIP |

官网模式不读取 Scoop 清单。下载需用户确认。Windows ZIP 和 Linux 可托管的 ZIP 会隔离解包并登记，Linux 只给指定入口设置执行位。macOS 安装包、Linux tar.xz 和 AppImage 需选址保存，校验后自行安装并“添加版本”。AppImage 请在确认来源可信后设置执行权限。校验值只能检查文件是否与清单一致，无法独立证明来源可信。暂未接入 Linux ARM64 的 Blender 和 Krita、Windows ARM64 的 Krita。

### 可选的 Scoop 来源

Windows 用户安装目录取 SCOOP 环境变量下的 apps，缺省为 %USERPROFILE%/scoop/apps。只读扫描和安装指令相互独立。没有安装 Scoop 仍能官网直下。Scoop 模式显示本机 Extras 清单中的版本，可能落后于官网。刷新只会重读本地清单。仅支持三款内置软件，未添加 Extras 时需先自行配置。**确认执行后，Scoop 可能刷新清单、切换 current、更新命令或快捷方式。** BuildBay 不代为安装 Scoop、添加 bucket 或绕过 PowerShell 执行策略。

0.1.0 的本地库和所选版本会保留，原封不动的内置源迁移至官网模式。改过的版本源保留在“自定义”中。上游字段、访问频率和版号可能变化。

## 用配置接入软件

从左下角“导入配置”选择一个 JSON 文件，每个文件对应一款软件。相同 ID 不会覆盖现有记录。导出内容包含本机路径和自定义脚本，分享前请检查。首次扫描后预设会存入软件库，更新源码中的预设不会覆盖已有定制。

- [独立游戏样例](examples/island.json) 使用两个 Windows 示例路径。请先改成自己的路径，或者导入后通过版本菜单选择实际 EXE。无需服务器。
- [Godot 历史版本样例](examples/godot-history.json) 适用于 Windows x64。进入“在线版本”后读取最近 8 条发布记录，筛选包含 SHA-256 的 Windows x64 稳定版。它有独立的 ID 和安装目录。
- [内置预设](src/catalog.json) 定义扫描规则，官网解析见 [official.ts](src/official.ts)。文件本身为预设数组，导入功能接受其中的单个对象。

最小配置如下。

```json
{
  "id": "my-game",
  "name": "My Game",
  "versions": [{ "version": "0.1.0", "path": "D:/Builds/0.1.0/My Game.exe" }]
}
```

ID 和版本名须以英文字母或数字开头，允许点、下划线、加号、短横线，最多 64 个字符。可选字段包括 description、selected、cover（explorer、fox、knight）和 scan（package、executable）。导入后，带 scan 的软件可用“重新扫描”读取 Scoop 目录。版本按名称中的数字排序，未实现完整的 SemVer 优先级。

### 版本源与脚本

在“软件设置 → 版本源与脚本”中设置远程 HTTPS 地址或内嵌 JSON，也可在配置文件的 source 中提供 url 或 data，二选一。无脚本时，数据是对象数组，每项包含以下字段。

| 字段 | 内容 |
| --- | --- |
| version | 唯一版本名 |
| url | 不含账户密码的 HTTPS 安装包地址 |
| sha256 | 64 个十六进制字符。发布者可用 PowerShell 的 Get-FileHash 获取 |
| executable | 托管 ZIP 内的相对启动路径，包含包内顶层目录。仅下载的安装包可留空 |

如果上游字段不同，将同步 JavaScript 函数粘贴到编辑器，用“测试解析”查看结果。下面假设上游 JSON 有一个 builds 数组。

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

脚本以纯文本存于 source.script，在独立 QuickJS 上下文中处理传入的 JSON。没有 DOM、Tauri、Node.js、网络或文件系统接口。脚本限 64 KiB，输入和输出各限 2 MiB，每次最多 200 项，运行时限制 24 MiB 内存和约 250 ms 执行时间。当前在界面线程执行，耗时脚本可能造成短暂停顿。

## 存储和限制

- 设置页显示数据目录。Windows 默认 %LOCALAPPDATA%\\studio.bcli.buildbay，library.json 保存版本和选择，packages 下按软件 ID、版本分目录安装。备份时关闭客户端。暂不支持多实例并行编辑。
- 支持 HTTPS 下载、SHA-256 校验和 ZIP 中的存储及 Deflate 压缩。下载上限 4 GiB、解压上限 16 GiB、最多 10 万项。拒绝路径穿越、链接、特殊文件和覆盖已有版本目录。仅安装可信程序。
- 同一时间安装一个版本。请等待安装结束后再关闭客户端。中断后需重新下载。若已解除关联且文件仍在，可从原目录重新添加启动程序。暂未实现断点续传、卸载文件、增量更新、任意前端插件、独立品牌打包、商业支付及 DRM。
- 封面为项目原创生成插图，应用图标从本机 EXE 读取。软件名称与图标归各自权利人所有。当前仅供开发试用，外部分发前需复核依赖许可、通知、签名和安装流程。

## 本地开发

仓库附有手动触发的 [Desktop checks](.github/workflows/desktop.yml) 工作流，分别在 Windows、macOS、Linux 运行测试与编译，参考 [Tauri 官方构建流程](https://v2.tauri.app/distribute/pipelines/github/)。不会自动发布。

安装 Node.js 22.12+ 和 npm、Rust stable，以及 [Tauri Windows 构建依赖](https://v2.tauri.app/start/prerequisites/)。推荐 MSVC 工具链。本次 Windows x64 也验证了 Rust GNU 与 MinGW-w64 的便携构建。GNU 构建时将目标目录放在无空格路径。

```powershell
npm ci
npm run tauri dev
```

仅运行 Vite 无法访问本地软件库。以下命令检测类型、运行单元测试并嵌入前端生成本地可执行文件。

```powershell
npm run build
npm test
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml --release --features custom-protocol --locked
```

可执行文件在 src-tauri/target/release 下，或位于自定义 CARGO_TARGET_DIR 的 release 目录。该目录中如有 WebView2Loader.dll，请一并复制。

[开发路线](PLAN.md) · [协作约定](AGENTS.md)
