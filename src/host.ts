import { invoke } from '@tauri-apps/api/core'
import type { Library, LocalBuild, Profile, Release } from './types'
import { mergeScan, presets } from './model'
import { resolveProvider } from './providers'
import { officialReleases } from './official'
import { channelFor, migrate } from './updates'
import { runtime, type Platform } from './runtime'
import { isEnglish } from './i18n'
import { LocalizedError } from './messages'

export interface ScoopInfo {
  available: boolean
  packages: Record<string, { version: string; installed: boolean }>
}

export const info = () => invoke<ScoopInfo>('scoop_info')
export async function initialize() {
  Object.assign(runtime, await invoke<Platform>('system_info'))
  return load()
}

export async function scan(app: Profile): Promise<Profile> {
  return app.scan && runtime.os === 'windows'
    ? mergeScan(app, await invoke<LocalBuild[]>('scan_versions', { spec: app.scan }))
    : app
}

export const save = (library: Library) => invoke<void>('save_library', { library })

export async function load(): Promise<Library> {
  const saved = await invoke<Library | null>('load_library')
  if (saved) return migrate(saved)
  const apps = await Promise.all(presets().map(scan))
  const library = { schema: 1 as const, active: apps[0].id, apps }
  await save(library)
  return library
}

export const fetchText = (url: string) => invoke<string>('fetch_feed', { url })
export async function candidates(app: Profile): Promise<Release[]> {
  switch (channelFor(app)) {
    case 'official':
      return officialReleases(app.id, runtime.os, runtime.arch, fetchText)
    case 'custom':
      return releases(app)
    case 'scoop': {
      const scoop = await info()
      if (!scoop.available)
        throw new LocalizedError(
          '未检测到 Scoop，请选择官网直下。',
          'Scoop was not found. Choose Official instead.',
        )
      const item = scoop.packages[app.id]
      if (!item)
        throw new LocalizedError(
          '找不到该软件的本机 Extras 清单，请先配置 Scoop Extras 或选择官网直下。',
          'No local manifest was found for this app. Set up Scoop Extras or choose Official.',
        )
      return [
        {
          kind: 'scoop',
          version: item.version,
          installed: item.installed,
          url: '',
          sha256: '',
          executable: '',
        },
      ]
    }
  }
}

export const scoopInstall = (id: string, version: string) =>
  invoke<LocalBuild[]>('scoop_install', { id, version })
export const download = ({ url, sha256 }: Release) =>
  invoke<string | null>('download_file', { url, sha256, english: isEnglish() })
export async function releases(app: Profile) {
  if (!app.source) return []
  const { url, data, script } = app.source
  const input = url ? await invoke<string>('fetch_feed', { url }) : JSON.stringify(data)
  return resolveProvider(script ?? '', input)
}

export const install = (id: string, release: Release) =>
  invoke<LocalBuild>('install_version', { id, release })
export const activate = (id: string, version: string, folder: boolean) =>
  invoke<void>('activate', { id, version, folder })
export const folder = () => invoke<string>('library_folder')
export const browse = () => invoke<string | null>('pick_executable', { english: isEnglish() })
export const exportConfig = (profile: Profile) =>
  invoke<boolean>('export_profile', { profile, english: isEnglish() })
export const icon = (id: string, version: string) =>
  invoke<{ width: number; height: number; pixels: number[] }>('app_icon', { id, version })
