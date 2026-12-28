import { LocalizedError } from './messages'
export interface OfficialRelease {
  version: string
  url: string
  sha256: string
  executable: string
  kind: 'zip' | 'file'
}

type Platform = 'windows' | 'macos' | 'linux'
type FetchText = (url: string) => Promise<string>
const blenderRoot = 'https://download.blender.org/release/'
const kritaRoot = 'https://download.kde.org/stable/krita/'
const godotRoot = 'https://github.com/godotengine/godot/releases/download/'
const newestFirst = (a: string, b: string) => b.localeCompare(a, 'en', { numeric: true })

// Extract plain relative names only. Never follow arbitrary links from a directory listing.
function entries(html: string): string[] {
  const links = html.matchAll(/\bhref\s*=\s*["']([a-zA-Z0-9._-]+\/?)["']/gi)
  return [...new Set(Array.from(links, (match) => match[1]))]
}

function checksum(text: string, filename: string): string {
  for (const line of text.split(/\r?\n/)) {
    const match = /^([a-f\d]{64})\s+\*?(\S+)$/i.exec(line.trim())
    if (match && match[2] === filename) return match[1].toLowerCase()
  }
  throw new LocalizedError(
    `官方清单没有提供 ${filename} 的 SHA-256`,
    `The official manifest has no SHA-256 digest for ${filename}.`,
  )
}

function release(version: string, url: string, sha256: string, executable = ''): OfficialRelease {
  return { version, url, sha256, executable, kind: executable ? 'zip' : 'file' }
}

async function blender(os: Platform, arch: string, read: FetchText) {
  const cpu = arch === 'aarch64' ? 'arm64' : 'x64'
  const extension = { windows: 'zip', macos: 'dmg', linux: 'tar.xz' }[os]
  const suffix = `-${os}-${cpu}.${extension}`
  // Intel Macs stopped receiving builds after the 4.5 series.
  const series = entries(await read(blenderRoot))
    .filter((x) => /^Blender\d+\.\d+\/$/.test(x))
    .filter((x) => os !== 'macos' || cpu !== 'x64' || x === 'Blender4.5/')
    .sort(newestFirst)
    .slice(0, 3)
  const results = await Promise.all(
    series.map(async (folder) => {
      const base = blenderRoot + folder
      const branch = folder.slice('Blender'.length, -1)
      const filename = entries(await read(base))
        .filter(
          (name) =>
            name.startsWith(`blender-${branch}.`) &&
            name.endsWith(suffix) &&
            /^blender-\d+\.\d+\.\d+$/.test(name.slice(0, -suffix.length)),
        )
        .sort(newestFirst)[0]
      if (!filename) return null
      const stem = filename.slice(0, -suffix.length)
      const sha256 = checksum(await read(`${base}${stem}.sha256`), filename)
      return release(
        stem.slice('blender-'.length),
        base + filename,
        sha256,
        os === 'windows' ? filename.slice(0, -4) + '/blender.exe' : '',
      )
    }),
  )
  return results.filter((item) => item !== null)
}

async function krita(os: Platform, read: FetchText) {
  // KDE publishes separate stable branches (e.g. 5.3.5 and 6.0.5) and four-part hotfixes.
  const versions = entries(await read(kritaRoot))
    .filter((x) => /^\d+(?:\.\d+){2,3}\/$/.test(x))
    .map((x) => x.slice(0, -1))
    .sort(newestFirst)
  const majors = versions.filter((v, i) => !i || v.split('.')[0] !== versions[i - 1].split('.')[0])
  return Promise.all(
    majors.slice(0, 3).map(async (version) => {
      const filename = {
        windows: `krita-x64-${version}.zip`,
        macos: `krita-${version}-signed.dmg`,
        linux: `krita-${version}-x86_64.AppImage`,
      }[os]
      const url = kritaRoot + version + '/' + filename
      const sha256 = checksum(await read(url + '.sha256'), filename)
      return release(version, url, sha256, os === 'windows' ? `krita-x64-${version}/bin/krita.exe` : '')
    }),
  )
}

function godotSuffixes(os: Platform, arch: string) {
  const arm = arch === 'aarch64'
  if (os === 'macos') return [arm ? 'macos.arm64' : 'macos.x86_64', 'macos.universal', 'osx.universal']
  if (os === 'windows') return [arm ? 'windows_arm64.exe' : 'win64.exe']
  return arm ? ['linux.arm64'] : ['linux.x86_64', 'x11.64']
}

async function godot(os: Platform, arch: string, read: FetchText) {
  const data: unknown = JSON.parse(
    await read('https://api.github.com/repos/godotengine/godot/releases?per_page=8'),
  )
  if (!Array.isArray(data))
    throw new LocalizedError('无法解析 Godot 官方发行清单', 'Could not read the official Godot release list.')
  const results = new Map<string, OfficialRelease>()
  for (const item of data.slice(0, 8)) {
    if (item?.draft || item?.prerelease || typeof item?.tag_name !== 'string' || !Array.isArray(item.assets))
      continue
    const tag = item.tag_name
    const version = /^(\d+\.\d+(?:\.\d+)?)-stable$/.exec(tag)?.[1]
    if (!version) continue
    for (const suffix of godotSuffixes(os, arch)) {
      const name = `Godot_v${tag}_${suffix}.zip`
      const url = godotRoot + tag + '/' + name
      const file = item.assets.find((a: { name?: string }) => a?.name === name)
      if (file?.browser_download_url !== url || typeof file.digest !== 'string') continue
      const digest = /^sha256:([\da-f]{64})$/i.exec(file.digest)
      if (!digest) continue
      results.set(
        version,
        release(version, url, digest[1].toLowerCase(), os === 'macos' ? '' : name.slice(0, -4)),
      )
      break
    }
  }
  return [...results.values()].sort((a, b) => newestFirst(a.version, b.version))
}

export async function officialReleases(
  id: string,
  os: Platform,
  arch: string,
  fetchText: FetchText,
): Promise<OfficialRelease[]> {
  if (arch !== 'x86_64' && arch !== 'aarch64')
    throw new LocalizedError(
      `暂不支持 ${arch} 官方包`,
      `Official packages for ${arch} are not supported yet.`,
    )
  if (arch === 'aarch64' && ((id === 'krita' && os !== 'macos') || (id === 'blender' && os === 'linux'))) {
    throw new LocalizedError(
      `暂未接入该软件的 ${os} ARM64 官方包`,
      `Official ${os} ARM64 packages are not available for this app yet.`,
    )
  }
  let releases: OfficialRelease[]
  switch (id) {
    case 'blender':
      releases = await blender(os, arch, fetchText)
      break
    case 'krita':
      releases = await krita(os, fetchText)
      break
    case 'godot':
      releases = await godot(os, arch, fetchText)
      break
    default:
      throw new LocalizedError('该软件没有内置官方版本源', 'This app has no built-in official source.')
  }
  if (!releases.length)
    throw new LocalizedError(
      '官方目录未返回与系统匹配且包含 SHA-256 的版本',
      'No official release with a matching platform and SHA-256 digest was found.',
    )
  return releases
}
