# Build Bay 协作约定

- 默认中文沟通。先读 PLAN.md 和 README.md 的相关段落，核对 git rev-parse --show-toplevel 和 git status -sb。保留已有改动，未经要求不提交、推送、发布、收款或上传玩家数据。
- 当前目标是 A。目标为 Windows、macOS、Linux，当前在 Windows x64 验证，Rust + Tauri 2、React + TypeScript、Vite 和 npm。保持本地核心不依赖登录、网络、店铺或特定产品。B 的插件、C 的品牌和商业模块按需接入。不要预建无人使用的服务。
- src/ 放界面、类型、数据转换和桌面接口，src-tauri/src/ 放宿主命令与本地核心。examples/ 是可导入的用户配置。将品牌资源、软件列表、脚本和核心分开。更改清单和存档格式时维护示例、文档、兼容性和迁移测试。
- 将外部配置、脚本、远程元数据、压缩包和路径视为不可信。脚本只转换显式输入，禁止直接访问系统或以主页面权限执行。Rust 重验参数。不得拼接 shell 命令、自动启动导入的文件或开放任意文件读写接口。保持 Tauri 权限和 CSP 最小化。
- 不自行删除、改名、覆盖或升级外部安装。用户在 Windows 客户端选择 Scoop 并明确二次确认后，可调用白名单中的安装或更新命令。测试使用隔离的模拟目录，不更新开发机的真实 Scoop。管理目录内的安装也要隔离暂存、验证校验和与相对路径并拒绝覆盖。不得把本地状态当作商业购买凭证。密钥、账户信息、真实用户路径和支付数据不得入库。
- 首次运行 npm ci。前端执行 npm run build 和 npm test，Rust 执行 cargo fmt --manifest-path src-tauri/Cargo.toml -- --check、cargo test --manifest-path src-tauri/Cargo.toml。桌面开发用 npm run tauri dev。联调使用临时数据目录和可丢弃的样例，避免修改真实库。依赖更改保留两个锁文件。
- 新版提示按软件所选来源比较本机最高版本，切勿将预发布、来源失败或当前故意选择的旧版本误报为有更新。自定义脚本后台检查须由用户开启。macOS 和 Linux 不显示 Scoop，官网直下不依赖任何包管理器。
- 涉及 UI 时检查窄窗口、键盘、错误、空列表和中英文路径。涉及安装时验证正常包、错误哈希、越界路径、已存在目标、断网和重启。区分浏览器预览、真实桌面运行与单元测试。修改后检查 git diff --check、git status --short 和新增文件。报告未测内容与已知限制，不将路线图写成完成记录。
- 产品展示名为 Build Bay。可执行文件名、应用标识和已保存的来源字段保持兼容。README.md 与 docs/ 下的中英文指南要同步维护。文档站由 GitHub Pages 直接发布 main 分支的 docs/，无需构建。发布前检查两种语言的页面、锚点、下载链接和示例。
- 0.3.1 起，稳定版签名流程见 [scripts/README.md](scripts/README.md)。沿用 src-tauri/update-key.hex 对应的签名密钥，绝不提交私钥。Windows 便携版需验证原地替换、失败回滚与启动确认。发布前核对 ZIP、SHA256SUMS.txt 和 buildbay-update.json，发布后运行 live_latest_release。
