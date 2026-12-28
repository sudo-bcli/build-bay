// The desktop host sends plain strings. Match only its known messages and leave
// paths, app names, and any details provided by the OS or a dependency intact.
const messages = new Map([
  ['无效的软件 ID', 'Invalid app ID.'],
  ['请选择 .json 文件', 'Choose a .json file.'],
  ['请勿使用软件库保留文件名 library.json', 'The name library.json is reserved. Choose another file name.'],
  ['未初始化软件库', 'The library has not been initialized.'],
  ['版本源地址无效', 'Invalid release feed URL.'],
  ['请输入不含登录信息的 HTTPS URL', 'Enter an HTTPS URL without credentials.'],
  ['版本清单超过 2 MiB', 'The release list exceeds 2 MiB.'],
  ['版本清单必须为 UTF-8', 'The release list must use UTF-8.'],
  ['找不到软件', 'App not found.'],
  ['版本名称无效或已存在', 'The version name is invalid or already in use.'],

  [
    '不支持的库格式，请保留原始 library.json',
    'Unsupported library format. Keep the original library.json file.',
  ],
  ['软件 ID 无效、重复或名称为空', 'An app ID is invalid or duplicated, or an app name is empty.'],
  ['当前软件不存在', 'The selected app is missing from the library.'],
  ['请先将此版本添加到软件库', 'Add this version to the library first.'],
  [
    '软件库超过 16 MiB，请减小内嵌配置',
    'The library exceeds 16 MiB. Reduce the size of the inline profiles.',
  ],
  [
    '扫描规则只能使用 Scoop 软件名和相对 EXE 路径',
    'Use a Scoop package name and a relative EXE path for scanning.',
  ],
  ['缺少 Windows 系统目录', 'Windows system folder not found.'],
  ['找不到安装目录', 'Installation folder not found.'],
  ['找不到启动程序，请修改路径或重新扫描', 'Executable not found. Edit the path or rescan.'],
  [
    '启动文件没有执行权限，请确认来源可信后在文件属性中允许执行',
    'The file lacks execute permission. If you trust its source, allow execution in the file properties.',
  ],

  ['Scoop 安装仅支持 Windows', 'Scoop installation is available only on Windows.'],
  [
    'Scoop 仅支持内置的 Blender、Krita 和 Godot',
    'Use Scoop with the built-in Blender, Krita or Godot profile.',
  ],
  ['未找到有效的 Scoop Extras 清单', 'No valid Scoop Extras manifest found.'],
  [
    'Scoop 清单已变化，请刷新后重新确认版本',
    'The Scoop manifest changed. Refresh and confirm the version again.',
  ],
  [
    '无法核实 Scoop 的安装来源，请在 Scoop 中检查',
    'Could not verify the installation source. Check it in Scoop.',
  ],
  [
    '现有安装并非来自 Scoop Extras，请使用原来源管理',
    'This app came from outside Scoop Extras. Use its original source.',
  ],
  ['Scoop 正在处理另一项任务', 'Scoop is busy with another task.'],
  ['未检测到本机 Scoop', 'Scoop was not detected on this computer.'],
  ['Scoop 目录必须位于本机磁盘', 'The Scoop folder must be on a local drive.'],
  ['找不到 Windows 系统目录', 'Windows system folder not found.'],
  [
    '未找到指定版本。Scoop 可能刷新了清单或保留了锁定版本，请重新扫描',
    'Version not found. Scoop may have refreshed the manifest or kept a pinned version. Rescan to check.',
  ],

  ['安装路径含有不安全的名称', 'The installation path contains an unsafe name.'],
  ['安装目录不能是重解析点', 'The installation folder cannot be a reparse point.'],
  ['安装位置必须是普通目录', 'Choose a regular folder for installation.'],
  [
    '目标已存在，请另选位置或直接添加已有程序',
    'Destination exists. Choose another location or add the existing app.',
  ],
  ['SHA-256 校验不匹配，已放弃下载内容', 'SHA-256 mismatch. The download was discarded.'],
  ['需要 64 位十六进制 SHA-256 校验值', 'Provide a 64-digit hexadecimal SHA-256 checksum.'],
  ['无效下载地址', 'Invalid download URL.'],
  ['只能使用不含登录凭据的 HTTPS 下载地址', 'Use an HTTPS download URL without credentials.'],
  [
    '只支持保存 .dmg、.zip、.tar.xz 或 .AppImage 安装包',
    'Choose a .dmg, .zip, .tar.xz or .AppImage package.',
  ],
  ['下载地址缺少文件名', 'The download URL is missing a file name.'],
  ['安装包文件名不是有效的 UTF-8', 'The package file name must use UTF-8.'],
  ['请提供有效的文件名', 'Enter a valid file name.'],
  [
    '请保留安装包原有的扩展名，并选择本地绝对路径',
    'Keep the original package extension and choose an absolute local path.',
  ],
  ['文件名缺少扩展名', 'The file name is missing an extension.'],
  ['请选择保存目录', 'Choose a folder to save the file.'],
  ['安装包超过 4 GiB', 'The package exceeds 4 GiB.'],
  ['ZIP 内的文件过多', 'The ZIP contains too many files.'],
  ['无效安装目录', 'Invalid installation folder.'],
  ['不允许在安装包中包含链接或特殊文件', 'Packages cannot contain links or special files.'],
  ['解压后超过 16 GiB', 'The extracted files exceed 16 GiB.'],
  ['无效 ZIP 路径', 'Invalid path in the ZIP.'],
  ['解压后的文件大小与清单不符', 'The extracted file size differs from the size listed in the ZIP.'],
  [
    'ZIP 内没有找到指定的启动程序，请核对相对路径',
    'Executable not found in the ZIP. Check the relative path.',
  ],
  [
    'macOS 请先保存安装包，手动安装后选择 .app',
    'On macOS, save the package, install it manually, then select the .app.',
  ],
  ['需要 ZIP 内 .exe 的相对路径', 'Provide the relative path to the .exe inside the ZIP.'],
  ['管理目录必须是绝对路径', 'The managed folder requires an absolute path.'],
])

const withDetail = new Map([
  ['无法读取 Scoop', 'Could not read Scoop data'],
  ['Scoop 任务中断', 'Scoop task interrupted'],
  ['无法启动 Scoop', 'Could not start Scoop'],
  ['无法读取启动程序', 'Could not read the executable'],
  ['无法打开', 'Could not open the file or folder'],
  ['读取版本源失败', 'Could not read the release feed'],
  ['无法读写安装文件', 'Could not read or write installation files'],
  ['下载安装包失败', 'Package download failed'],
  ['无法读取 ZIP', 'Could not read the ZIP'],
  ['无法读取 ZIP 文件', 'Could not read a file in the ZIP'],
  ['解压任务失败', 'Extraction failed'],
])

export function nativeMessage(raw: string): string {
  const known = messages.get(raw)
  if (known) return known

  const library = /^(无法读取|请检查) (.+[\\/]library\.json)：(.+)$/s.exec(raw)
  if (library) {
    const [, action, path, detail] = library
    return (action === '无法读取' ? 'Could not read ' : 'Check ') + path + ' — ' + detail
  }
  const version = /^(.+) 的版本重复、格式无效或不是本机启动程序的绝对路径$/s.exec(raw)
  if (version)
    return version[1] + ' has a duplicate or invalid version, or an invalid absolute executable path.'
  const scoop = /^Scoop 操作失败（(.+)），请检查网络、PowerShell 执行策略和 Scoop 状态$/.exec(raw)
  if (scoop)
    return 'Scoop failed (' + scoop[1] + '). Check the network, PowerShell execution policy and Scoop status.'

  const split = raw.indexOf('：')
  const prefix = split > 0 && withDetail.get(raw.slice(0, split))
  return prefix ? prefix + ' — ' + raw.slice(split + 1) : raw
}
