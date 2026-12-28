import { expect, it } from 'vitest'
import { parseProfile } from '../src/model'
import { resolveProvider } from '../src/providers'
import history from '../examples/godot-history.json'
import island from '../examples/island.json'

it('游戏示例和历史版本示例可直接导入', async () => {
  expect(parseProfile(island).selected).toBe('0.2.0')
  const source = parseProfile(history).source!
  const zip = {
    name: 'Godot_v4.4-stable_win64.exe.zip',
    browser_download_url: 'https://example.org/app.zip',
    digest: 'sha256:' + 'ab'.repeat(32),
  }
  const release = { tag_name: '4.4-stable', assets: [zip] }
  const input = [release, { ...release, draft: true }, { ...release, assets: [] }]
  expect(await resolveProvider(source.script!, JSON.stringify(input))).toMatchObject([
    { version: '4.4', executable: 'Godot_v4.4-stable_win64.exe' },
  ])
})
