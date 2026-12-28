import { afterEach, describe, it, expect, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { candidates } from '../src/host'
import { parseProfile, presets, checkPath } from '../src/model'
import { validateReleases } from '../src/providers'
import type { Profile, Release } from '../src/types'
import { runtime } from '../src/runtime'
import { compareNumeric, channelFor, mayCheck, updateFor, migrate } from '../src/updates'
import legacy from '../src/v1-sources.json'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
const command = vi.mocked(invoke)
afterEach(() => {
  runtime.os = 'windows'
  command.mockReset()
})
const app: Profile = {
  ...presets()[0],
  selected: '1.0',
  versions: ['1.0', '1.9'].map((version) => ({ version, path: 'D:/Game/Game.exe', origin: 'Local' })),
}
const release: Release = {
  version: '1.10',
  sha256: 'ef'.repeat(32),
  url: 'https://example.org/game.zip',
  executable: 'Game.exe',
}

describe('更新提示', () => {
  it.each([
    ['1.10', '1.9'],
    ['1.1.0', '1.1-rc.10'],
    ['5.3.4.1', '5.3.4'],
    ['v4.9', '4.8-stable'],
    ['2.0-rc.10', '2.0-rc.2'],
  ])('数值比较 %s > %s', (next, local) => {
    expect(compareNumeric(next, local)).toBeGreaterThan(0)
    expect(compareNumeric(local, next)).toBeLessThan(0)
  })
  it('已安装新版时使用旧版本不报警，忽略候选版与构建元数据', () => {
    expect(
      updateFor(
        app,
        ['1.9.0+rebuild', '2.0-rc1', '1.8', 'latest'].map((version) => ({ ...release, version })),
      ),
    ).toBeNull()
    expect(updateFor(app, [release, { ...release, version: 'v1.11' }])).toEqual({
      local: '1.9',
      newest: 'v1.11',
    })
    expect(updateFor({ ...app, versions: [] }, [release])).toBeNull()
    expect(
      updateFor({ ...app, versions: app.versions.map((b) => ({ ...b, version: 'nightly' })) }, [release]),
    ).toBeNull()
  })
  it('只有本地授权后才允许后台读取自定义脚本', () => {
    const profile = parseProfile({
      ...app,
      id: 'indie',
      name: 'Demo',
      source: { data: [release] },
      checkCustom: true,
    })
    expect(mayCheck(profile)).toBe(false)
    expect(mayCheck({ ...profile, checkCustom: true })).toBe(true)
    expect(mayCheck(app)).toBe(true)
  })
})

describe('来源和兼容', () => {
  it('旧库只迁移未改动的默认版本源，保留用户数据与选择', () => {
    const data = legacy.krita.data.map(({ sha256, url, executable, version }) => ({
      sha256,
      url,
      executable,
      version,
    }))
    const apps = [
      { ...app, source: legacy.blender, channel: undefined },
      { ...app, id: 'krita', source: { data }, channel: undefined },
      {
        ...app,
        id: 'godot',
        source: { ...legacy.godot, script: 'function getVersions(){return []}' },
        channel: undefined,
      },
    ]
    const after = migrate({ schema: 1, active: 'blender', apps })
    expect(after.apps.map((a) => a.channel)).toEqual(['official', 'official', 'custom'])
    expect(after.apps[2].source).toEqual(apps[2].source)
    expect(after.apps[0].selected).toBe('1.0')
    expect(after.apps[0].source).toBeUndefined()
  })
  it('Scoop 仅在 Windows 读取本地清单，不向其他来源发送请求', async () => {
    const win = { ...app, channel: 'scoop' as const }
    command.mockResolvedValue({
      available: true,
      packages: { blender: { version: '5.3.1', installed: true } },
    })
    expect(await candidates(win)).toMatchObject([{ kind: 'scoop', version: '5.3.1', installed: true }])
    expect(command.mock.calls).toEqual([['scoop_info']])
    expect(channelFor(win, 'linux')).toBe('official')
    expect(channelFor(win, 'macos')).toBe('official')
    expect(channelFor({ ...win, id: 'game' })).toBe('custom')
  })
  it('没有 Scoop 时明确提示，不能静默调用另一个来源', async () => {
    command.mockResolvedValue({ available: false, packages: {} })
    await expect(candidates({ ...app, channel: 'scoop' })).rejects.toThrow('未检测到')
  })
  it('按系统检查本地路径与安装文件', () => {
    checkPath('/Applications/软件.app', 'macos')
    checkPath('/opt/Studio/My Game', 'linux')
    expect(() => checkPath('/Applications/Test.exe', 'macos')).toThrow()
    expect(() => checkPath('relative', 'linux')).toThrow()
    expect(validateReleases([{ ...release, executable: 'game/bin/game' }], 'linux')[0].executable).toBe(
      'game/bin/game',
    )
    expect(validateReleases([{ ...release, url: 'https://example.org/game.dmg' }], 'macos')[0].kind).toBe(
      'file',
    )
    expect(
      validateReleases([{ ...release, url: 'https://example.org/game.AppImage' }], 'linux')[0].kind,
    ).toBe('file')
  })
})
