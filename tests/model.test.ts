import { afterEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import legacy from '../src/v1-sources.json'
import { load, releases } from '../src/host'
import { add, detach, mergeScan, parseProfile, presets, setBuild, update } from '../src/model'
import type { Library, LocalBuild } from '../src/types'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
const command = vi.mocked(invoke)
afterEach(() => {
  command.mockReset()
})

const game = { id: 'game', name: '小岛' }
const empty: Library = { schema: 1, active: '', apps: [] }
function build(version: string, origin: LocalBuild['origin'] = 'Local'): LocalBuild {
  return { version, origin, path: 'D:\\我的游戏\\' + version + '\\Island Game.exe' }
}

describe('软件库与本地版本', () => {
  it('单软件和多软件都可切换版本，各软件的选中项独立保存', () => {
    const app = parseProfile({ ...game, versions: [build('1.2'), build('1.10')] })
    const single = add(empty, app)
    expect(single.active).toBe('game')
    expect(app.selected).toBe('1.10')
    const other = parseProfile({ id: 'other', name: '测试', versions: [build('2.0')] })
    const both = add(single, other)
    const next = update(both, { ...app, selected: '1.2' })
    expect(next.active).toBe('other')
    expect(next.apps.map((a) => a.selected)).toEqual(['1.2', '2.0'])
    expect(parseProfile(JSON.parse(JSON.stringify(next.apps[0]))).selected).toBe('1.2')
    expect(single.apps[0].selected).toBe('1.10')
    expect(() => add(both, { ...app, id: 'GAME' })).toThrow('已存在')
  })

  it('导入时去除特权来源和未知属性，保留用户路径与有效选项', () => {
    const app = parseProfile({
      ...game,
      name: ' 小岛 ',
      cover: 'invalid',
      unsafe: true,
      selected: 'missing',
      versions: [build('v1', 'BuildBay')],
    })
    expect(app.name).toBe('小岛')
    expect(app.cover).toBeUndefined()
    expect(app).not.toHaveProperty('unsafe')
    expect(app.versions).toEqual([build('v1')])
    expect(app.selected).toBe('v1')
  })

  it('编辑未选版本不更改选择，编辑选中版本跟随新名称，重复更名不破坏旧值', () => {
    const original = setBuild(setBuild(parseProfile(game), build('a')), build('b'))
    const edited = setBuild(original, build('c'), 'a')
    expect(edited.selected).toBe('b')
    expect(() => setBuild(edited, build('C'), 'b')).toThrow('已存在')
    const renamed = setBuild(edited, build('d'), 'b')
    expect(renamed.selected).toBe('d')
    expect(renamed.versions).toEqual([build('d'), build('c')])
    expect(original.versions).toEqual([build('b'), build('a')])
  })

  it('多次扫描更新 Scoop 路径，不覆盖手动登记和 BuildBay 安装，不切换当前版本', () => {
    const first = mergeScan(parseProfile(game), [build('1', 'Scoop'), build('2', 'Scoop')])
    expect(first.selected).toBe('2')
    const local = setBuild(setBuild(first, build('3', 'BuildBay')), build('4'))
    const moved = { ...build('2', 'Scoop'), path: 'C:/New/Game.exe' }
    const found = [moved, build('3', 'Scoop'), build('4', 'Scoop'), build('5', 'Scoop')]
    const merged = mergeScan(local, found)
    expect(merged.selected).toBe('4')
    expect(merged.versions).toEqual([
      found[3],
      build('4'),
      build('3', 'BuildBay'),
      moved,
      build('1', 'Scoop'),
    ])
    expect(mergeScan(merged, found)).toEqual(merged)
    expect(first.versions[0]).toEqual(build('2', 'Scoop'))
  })

  it('移除当前版本主动回退，移除最后一项后可重新添加', () => {
    const app = parseProfile({ ...game, versions: [build('1'), build('2'), build('3')], selected: '2' })
    const next = detach(app, '1')
    expect(next.selected).toBe('2')
    expect(detach(next, '2').selected).toBe('3')
    const last = detach(detach(next, '2'), '3')
    expect(last.versions).toEqual([])
    expect(last.selected).toBeUndefined()
    expect(setBuild(last, build('4')).selected).toBe('4')
  })

  it('重新扫描仅大小写改变的版本目录后，选中值与实际目录保持一致', () => {
    const app = mergeScan(parseProfile(game), [build('1-RC', 'Scoop')])
    const next = mergeScan(app, [build('1-rc', 'Scoop'), build('2', 'Scoop')])
    expect(next.versions).toHaveLength(2)
    expect(next.selected).toBe('1-rc')
  })

  it.each([
    { id: '../other' },
    { name: '  ' },
    { versions: {} },
    { versions: [build('A'), build('a')] },
    { versions: [build('1.')] },
    ...['demo.exe', 'C:\\a.bat', '\\\\server\\game.exe', 'C:/game:secret.exe', 'C:/a|b.exe'].map((path) => ({
      versions: [{ version: '1', path }],
    })),
    { scan: { package: 'demo', executable: '../demo.exe' } },
    { scan: { package: '../bad', executable: 'demo.exe' } },
    { scan: { package: 'demo.', executable: 'demo.exe' } },
    { source: {} },
    { source: { data: [], url: 'https://example.org' } },
    { source: { url: 'http://example.org' } },
    { source: { url: 'https://user:pw@example.org' } },
    { source: { data: [], script: 1 } },
  ])('拒绝非法配置 %j', (invalid) => {
    expect(() => parseProfile({ ...game, ...invalid })).toThrow()
  })
})

describe('内置预设与离线数据', () => {
  const hash = 'ab'.repeat(32)
  const url = 'https://example.org/build.zip'
  const preset = (id: keyof typeof legacy) => ({
    ...presets().find((profile) => profile.id === id)!,
    source: legacy[id],
  })

  it('首次启动扫描本机并保存，已有本地库时不再添加预设或联网', async () => {
    command.mockResolvedValueOnce(null).mockResolvedValue([build('1.0', 'Scoop')])
    const first = await load()
    expect(first.apps.map((a) => a.id)).toEqual(['blender', 'krita', 'godot'])
    expect(first.apps.map((a) => a.selected)).toEqual(['1.0', '1.0', '1.0'])
    expect(command.mock.calls.map((call) => call[0])).toEqual([
      'load_library',
      'scan_versions',
      'scan_versions',
      'scan_versions',
      'save_library',
    ])
    expect(command).toHaveBeenLastCalledWith('save_library', { library: first })
    command.mockReset().mockResolvedValueOnce(empty)
    expect(await load()).toEqual(empty)
    expect(command).toHaveBeenCalledTimes(1)
  })

  it('Blender 读取 Scoop 64 位安装目录和摘要', async () => {
    const blender = preset('blender')
    command.mockResolvedValueOnce(
      JSON.stringify({
        version: '5.1.0',
        architecture: { '64bit': { url, hash, extract_dir: 'blender-5.1.0-windows-x64' } },
      }),
    )
    expect(await releases(blender)).toEqual([
      {
        version: '5.1.0',
        url,
        sha256: hash,
        executable: 'blender-5.1.0-windows-x64/blender.exe',
      },
    ])
    expect(command).toHaveBeenCalledWith('fetch_feed', { url: legacy.blender.url })
  })

  it('Krita 内嵌清单可完全离线解析', async () => {
    const list = await releases(preset('krita'))
    expect(list.length).toBeGreaterThan(0)
    for (const item of list) {
      expect(item.executable).toMatch(/\/bin\/krita\.exe$/i)
      expect(new URL(item.url).hostname).toBe('download.kde.org')
    }
    expect(command).not.toHaveBeenCalled()
  })

  it('Godot 只取 Windows x64 稳定版，缺少 SHA-256 时隐藏候选版本', async () => {
    const app = preset('godot')
    const asset = { name: 'Godot_v4.6-stable_win64.exe.zip', browser_download_url: url }
    const feed = {
      tag_name: '4.6-stable',
      assets: [
        { ...asset, name: 'Godot_v4.6-stable_win32.exe.zip' },
        { ...asset, digest: 'sha256:' + hash },
      ],
    }
    command.mockResolvedValueOnce(JSON.stringify(feed))
    expect(await releases(app)).toEqual([
      {
        version: '4.6',
        url,
        sha256: hash,
        executable: 'Godot_v4.6-stable_win64.exe',
      },
    ])
    command.mockResolvedValueOnce(JSON.stringify({ ...feed, assets: [asset] }))
    expect(await releases(app)).toEqual([])
  })
})
