import { describe, expect, it } from 'vitest'
import { resolveProvider, validateReleases } from '../src/providers'

const release = {
  version: '1.0-rc.2+win',
  url: 'https://example.org/demo.zip',
  sha256: 'ab'.repeat(32),
  executable: '程序目录/Demo Game.exe',
}

describe('版本源', () => {
  it('免脚本读取标准数组，规范化清单并丢弃未声明的字段', async () => {
    const raw = {
      ...release,
      executable: '程序目录\\Demo Game.exe',
      sha256: release.sha256.toUpperCase(),
      command: 'ignored',
    }
    expect(await resolveProvider('', JSON.stringify([raw]))).toEqual([release])
  })

  it('用户脚本按输入筛选版本，输入的文本不会被拼接执行', async () => {
    const data = { builds: [release, { ...release, version: 'old' }], comment: '");throw Error();//' }
    const code = 'function getVersions(data) { return data.builds.filter(item => item.version !== "old") }'
    expect(await resolveProvider(code, JSON.stringify(data))).toEqual([release])
  })

  it('无 DOM、网络、Tauri 或 Node.js 接口，跨次运行不共享变量', async () => {
    const code = [
      'function getVersions(data) {',
      '  for (const key of ["window", "document", "fetch", "require", "process", "__TAURI_INTERNALS__", "visited"]) {',
      '    if (key in globalThis) throw Error(key)',
      '  }',
      '  globalThis.visited = true',
      '  return data',
      '}',
    ].join('\n')
    for (let i = 0; i < 2; i++) expect(await resolveProvider(code, '[]')).toEqual([])
  })

  it('终止无限循环后仍可执行新脚本', async () => {
    await expect(resolveProvider('function getVersions() { while (true) {} }', '[]')).rejects.toThrow('超时')
    expect(await resolveProvider('const getVersions = data => data', '[]')).toEqual([])
  })

  it('内存超限和脚本异常不会被当成空结果', async () => {
    await expect(
      resolveProvider('function getVersions(){ return new ArrayBuffer(64 * 1024 * 1024) }', '[]'),
    ).rejects.toThrow()
    await expect(resolveProvider('throw { get message() { while(true){} } }', '[]')).rejects.toThrow(
      '脚本执行失败',
    )
    await expect(resolveProvider('async function getVersions() { return [] }', '[]')).rejects.toThrow('数组')
  })

  it('限制 JSON 和脚本的字节数并校验格式', async () => {
    await expect(resolveProvider('', 'x'.repeat(2 * 1024 * 1024 + 1))).rejects.toThrow('2 MiB')
    await expect(resolveProvider('文'.repeat(30_000), '[]')).rejects.toThrow('64 KiB')
    await expect(resolveProvider('', 'broken')).rejects.toThrow('JSON')
    expect(() => validateReleases(Array(201).fill(release))).toThrow('200')
  })

  it('拒绝 Windows 下重名的版本', () => {
    expect(() => validateReleases([release, { ...release, version: release.version.toUpperCase() }])).toThrow(
      '重复',
    )
  })

  it.each([
    { version: '..' },
    { version: '../bad' },
    { version: 'con.2' },
    { version: '1.' },
    { sha256: '0'.repeat(63) },
    { sha256: 'z'.repeat(64) },
    { url: 'http://example.org/demo.zip' },
    { url: 'https://user:password@example.org' },
    { executable: 'demo.bat' },
    { executable: 'D:/test.exe' },
    { executable: '/test.exe' },
    { executable: 'bin\\..\\test.exe' },
    { executable: 'file:stream.exe' },
    { executable: 'LPT1.exe' },
    { executable: 'bin./app.exe' },
    { executable: 'bin//app.exe' },
  ])('拒绝危险或不完整的版本字段 %j', (field) => {
    expect(() => validateReleases([{ ...release, ...field }])).toThrow('第 1 项')
  })
})
