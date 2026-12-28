import { describe, expect, it } from 'vitest'
import { officialReleases } from '../src/official'

const hash = '031b'.repeat(16)
const links = (...names: string[]) => names.map((name) => `<a href="${name}">${name}</a>`).join('\n')

describe('official release sources', () => {
  it.each([
    ['windows', 'x86_64', 'windows-x64.zip', 'blender-5.2.10-windows-x64/blender.exe'],
    ['windows', 'aarch64', 'windows-arm64.zip', 'blender-5.2.10-windows-arm64/blender.exe'],
    ['linux', 'x86_64', 'linux-x64.tar.xz', ''],
    ['macos', 'aarch64', 'macos-arm64.dmg', ''],
    ['macos', 'x86_64', 'macos-x64.dmg', ''],
  ] as const)(
    'Blender %s %s picks the highest matching patch and exact checksum',
    async (os, arch, suffix, exe) => {
      const branch = suffix === 'macos-x64.dmg' ? '4.5' : '5.2'
      const root = 'https://download.blender.org/release/'
      const base = root + 'Blender' + branch + '/'
      const name = `blender-${branch}.10-${suffix}`
      const releases = await officialReleases('blender', os, arch, async (url) => {
        if (url === root) return links(`Blender${branch}/`, 'https://elsewhere.invalid/', '../')
        if (url === base) return links(`blender-${branch}.9-${suffix}`, name, 'blender-6.1.2-windows-x64.zip')
        expect(url).toBe(`${base}blender-${branch}.10.sha256`)
        return `${'a'.repeat(64)}  ${name}.sig\r\n${hash.toUpperCase()} *${name}\r\n`
      })
      expect(releases).toEqual([
        {
          version: branch + '.10',
          sha256: hash,
          executable: exe,
          kind: exe ? 'zip' : 'file',
          url: base + name,
        },
      ])
    },
  )

  it.each([
    ['windows', 'x86_64', 'krita-x64-6.0.5.zip', 'krita-x64-6.0.5/bin/krita.exe'],
    ['macos', 'aarch64', 'krita-6.0.5-signed.dmg', ''],
    ['linux', 'x86_64', 'krita-6.0.5-x86_64.AppImage', ''],
  ] as const)('Krita %s keeps separate stable branches', async (os, arch, filename, executable) => {
    const root = 'https://download.kde.org/stable/krita/'
    const results = await officialReleases('krita', os, arch, async (url) => {
      if (url === root) return links('5.3.4/', '5.3.4.1/', '6.0.5/', '6.0.5/', '6.0.6-beta/', 'Plugin-1.2.3/')
      expect(url.endsWith('.sha256')).toBe(true)
      return hash + '  ' + url.split('/').pop()!.slice(0, -7)
    })
    expect(results.map((x) => x.version)).toEqual(['6.0.5', '5.3.4.1'])
    expect(results[0]).toMatchObject({
      url: root + '6.0.5/' + filename,
      executable,
      kind: executable ? 'zip' : 'file',
    })
  })

  function build(version: string, suffix: string) {
    const tag = version + '-stable'
    const name = `Godot_v${tag}_${suffix}.zip`
    const url = `https://github.com/godotengine/godot/releases/download/${tag}/${name}`
    return { tag_name: tag, assets: [{ name, browser_download_url: url, digest: 'sha256:' + hash }] }
  }

  it.each([
    ['windows', 'x86_64', 'win64.exe'],
    ['windows', 'aarch64', 'windows_arm64.exe'],
    ['linux', 'x86_64', 'linux.x86_64'],
    ['linux', 'aarch64', 'linux.arm64'],
    ['macos', 'x86_64', 'macos.x86_64'],
    ['macos', 'aarch64', 'macos.arm64'],
    ['macos', 'aarch64', 'macos.universal'],
  ] as const)('Godot %s %s %s filters unusable releases', async (os, arch, suffix) => {
    const foreign = build('4.9', suffix)
    foreign.assets[0].browser_download_url = 'https://elsewhere.invalid/' + foreign.assets[0].name
    const invalid = build('4.7', suffix)
    invalid.assets[0].digest = 'sha512:' + hash
    const results = await officialReleases('godot', os, arch, async () =>
      JSON.stringify([
        foreign,
        invalid,
        { ...build('4.10', suffix), prerelease: true },
        build('4.8', 'mono_' + suffix),
        build('4.8', suffix),
      ]),
    )
    expect(results).toEqual([
      {
        version: '4.8',
        sha256: hash,
        kind: os === 'macos' ? 'file' : 'zip',
        executable: os === 'macos' ? '' : 'Godot_v4.8-stable_' + suffix,
        url: build('4.8', suffix).assets[0].browser_download_url,
      },
    ])
  })

  it('reports network failures, incompatible platforms and invalid checksums', async () => {
    const offline = async () => {
      throw new Error('offline')
    }
    await expect(officialReleases('blender', 'windows', 'x86_64', offline)).rejects.toThrow('offline')
    await expect(officialReleases('krita', 'linux', 'aarch64', offline)).rejects.toThrow('ARM64')
    await expect(officialReleases('godot', 'windows', 'wasm32', offline)).rejects.toThrow('wasm32')
    await expect(officialReleases('krita', 'windows', 'x86_64', async () => links('5.3.5/'))).rejects.toThrow(
      'SHA-256',
    )
  })
})
