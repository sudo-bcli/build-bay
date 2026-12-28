import { getPreferences } from './preferences'

export type OS = 'windows' | 'macos' | 'linux'
export interface Platform {
  os: OS
  arch: string
}
export const runtime: Platform = { os: 'windows', arch: 'x86_64' }

export const platformName = { windows: 'Windows', macos: 'macOS', linux: 'Linux' }
export const entryLabel = {
  windows: '.exe',
  macos: '.app',
  get linux() {
    return getPreferences().locale === 'en' ? 'executable' : '可执行'
  },
}
