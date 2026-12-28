export type OS = 'windows' | 'macos' | 'linux'
export interface Platform {
  os: OS
  arch: string
}
export const runtime: Platform = { os: 'windows', arch: 'x86_64' }

export const platformName = { windows: 'Windows', macos: 'macOS', linux: 'Linux' }
export const entryLabel = { windows: '.exe', macos: '.app', linux: '可执行' }
