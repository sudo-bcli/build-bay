import { LocalizedError } from './messages'
import type { Library, LocalBuild, Profile, Source } from './types'
import catalog from './catalog.json'
import { runtime, type OS } from './runtime'

const part = /^[a-z0-9][a-z0-9._+-]{0,63}$/i
export function checkName(value: string, label: string) {
  if (!part.test(value) || value.endsWith('.')) {
    throw new LocalizedError(
      label + '须以字母或数字开头，最多 64 位，可包含 . _ + -',
      (label === '软件 ID' ? 'App IDs' : 'Version names') +
        ' must start with a letter or number. Use up to 64 letters, numbers or . _ + -, without a trailing dot.',
    )
  }
}

export function checkPath(path: string, os: OS = runtime.os) {
  if (os !== 'windows') {
    if (
      !path.startsWith('/') ||
      path.endsWith('/') ||
      /[\x00-\x1f]/.test(path) ||
      (os === 'macos' && !/\.app$/i.test(path))
    )
      throw new LocalizedError(
        os === 'macos' ? '请选择 .app 应用的绝对路径' : '请提供本机可执行文件的绝对路径',
        os === 'macos'
          ? 'Choose an absolute path to a .app bundle.'
          : 'Choose an absolute path to the local executable.',
      )
    return
  }
  if (!/^[a-z]:[\\/].+\.exe$/i.test(path) || /[<>:"|?*\x00-\x1f]/.test(path.slice(2)))
    throw new LocalizedError(
      '请提供本机 EXE 的绝对路径，例如 D:\\Games\\Demo.exe',
      'Enter an absolute path to the local EXE, such as D:\\Games\\Demo.exe.',
    )
}

export function checkSource(source: Source): Source {
  if (!source || typeof source !== 'object' || Array.isArray(source))
    throw new LocalizedError('版本源应为对象', 'The release source must be an object.')
  const { url, script, data } = source
  if ((url !== undefined) === (data !== undefined))
    throw new LocalizedError(
      '请在 url 和 data 之间选择一种版本源',
      'Set either url or data for the release source.',
    )
  if (url !== undefined) {
    if (typeof url !== 'string' || !URL.canParse(url) || !/^https:\/\/\S+$/i.test(url))
      throw new LocalizedError(
        '版本源需要完整的 HTTPS 地址',
        'Enter a full HTTPS URL for the release source.',
      )
    const parsed = new URL(url)
    if (parsed.username || parsed.password)
      throw new LocalizedError('地址不能包含登录信息', 'URLs cannot contain usernames or passwords.')
  }
  if (script !== undefined && (typeof script !== 'string' || new TextEncoder().encode(script).length > 65536))
    throw new LocalizedError('脚本须为 64 KiB 以内的文本', 'The script must be text up to 64 KiB.')
  return { url, data, script }
}

export function parseProfile(raw: unknown): Profile {
  if (!raw || typeof raw !== 'object')
    throw new LocalizedError('请导入一个软件配置对象', 'Import one app profile object.')
  const { id, name, description, versions = [], scan, selected, source, cover } = raw as Profile
  if (typeof id !== 'string' || typeof name !== 'string' || !name.trim() || name.length > 64)
    throw new LocalizedError(
      '请填写软件 ID 和名称（1 至 64 字）',
      'Enter an app ID and name (1–64 characters).',
    )
  checkName(id, '软件 ID')
  if (description !== undefined && (typeof description !== 'string' || description.length > 100))
    throw new LocalizedError('简介不能超过 100 字', 'Descriptions cannot exceed 100 characters.')
  if (
    scan !== undefined &&
    (!scan ||
      typeof scan.package !== 'string' ||
      !part.test(scan.package) ||
      scan.package.endsWith('.') ||
      typeof scan.executable !== 'string' ||
      !/\.exe$/i.test(scan.executable) ||
      !scan.executable.split(/[\\/]/).every((s) => part.test(s) && !s.endsWith('.')))
  )
    throw new LocalizedError(
      '请检查 Scoop 包名和包内的 EXE 相对路径',
      'Check the Scoop package name and the relative path to the EXE inside the package.',
    )
  if (!Array.isArray(versions))
    throw new LocalizedError('versions 应为版本数组', 'The versions field must be an array.')
  const list: LocalBuild[] = []
  for (const v of versions) {
    if (!v || typeof v.version !== 'string' || typeof v.path !== 'string')
      throw new LocalizedError('版本需要 version 和 path', 'Each entry needs a version and a path.')
    checkName(v.version, '版本名')
    checkPath(v.path)
    if (list.some((b) => same(b.version, v.version)))
      throw new LocalizedError('配置里有重复版本', 'The profile contains duplicate versions.')
    list.push({ version: v.version, path: v.path, origin: 'Local' })
  }
  return {
    id,
    channel: ['official', 'custom', 'scoop'].includes((raw as Profile).channel ?? '')
      ? (raw as Profile).channel
      : undefined,
    name: name.trim(),
    description,
    cover: cover && ['explorer', 'fox', 'knight'].includes(cover) ? cover : undefined,
    scan: scan && { package: scan.package, executable: scan.executable },
    source: source === undefined ? undefined : checkSource(source),
    versions: list.sort(byVersion),
    selected: list.find((b) => b.version === selected)?.version ?? list[0]?.version,
  }
}

export function presets() {
  return catalog.map(parseProfile)
}
export const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase()
export function byVersion(a: LocalBuild, b: LocalBuild) {
  return b.version.localeCompare(a.version, 'en', { numeric: true, sensitivity: 'base' })
}

export function update(lib: Library, app: Profile): Library {
  return { ...lib, apps: lib.apps.map((a) => (a.id === app.id ? app : a)) }
}

export function add(lib: Library, app: Profile): Library {
  if (lib.apps.some((a) => same(a.id, app.id)))
    throw new LocalizedError(
      '软件 ID 已存在，请使用其他 ID',
      'This app ID is already in use. Choose another ID.',
    )
  return { ...lib, apps: [...lib.apps, app], active: app.id }
}

export function mergeScan(app: Profile, found: LocalBuild[]): Profile {
  const versions = app.versions.slice()
  for (const item of found) {
    const prior = versions.find((v) => same(v.version, item.version))
    if (!prior) versions.push(item)
    else if (prior.origin === 'Scoop') versions[versions.indexOf(prior)] = item
  }
  versions.sort(byVersion)
  return {
    ...app,
    versions,
    selected:
      versions.find((v) => app.selected && same(v.version, app.selected))?.version ?? versions[0]?.version,
  }
}

export function setBuild(app: Profile, item: LocalBuild, previous?: string): Profile {
  checkName(item.version, '版本名')
  checkPath(item.path)
  const versions = app.versions.filter((v) => v.version !== previous)
  if (versions.some((v) => same(v.version, item.version)))
    throw new LocalizedError(
      '该版本已存在，请换一个版本名',
      'This version already exists. Choose a different name.',
    )
  versions.push(item)
  versions.sort(byVersion)
  return { ...app, versions, selected: !previous || previous === app.selected ? item.version : app.selected }
}

export function detach(app: Profile, version: string): Profile {
  const versions = app.versions.filter((v) => v.version !== version)
  return { ...app, versions, selected: app.selected === version ? versions[0]?.version : app.selected }
}
