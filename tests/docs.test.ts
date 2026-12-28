import { expect, it } from 'vitest'
import island from '../docs/island.json'
import example from '../examples/island.json'
import raven from '../docs/ref-raven.json'
import { parseProfile } from '../src/model'
import { resolveProvider } from '../src/providers'
import { mayCheck } from '../src/updates'

it('文档站的本地游戏示例与仓库示例一致，可以导入两个版本', () => {
  expect(island).toEqual(example)
  expect(parseProfile(island).versions).toHaveLength(2)
})

it('文档站的 Ref Raven 配置可离线解析，不授予自定义源后台检查权限', async () => {
  const app = parseProfile(raven)
  expect(app.checkCustom).toBeFalsy()
  expect(mayCheck({ ...app, versions: parseProfile(island).versions })).toBe(false)
  const releases = await resolveProvider(app.source?.script ?? '', JSON.stringify(app.source?.data))
  expect(releases).toEqual(raven.source.data)
  expect(releases[0].executable).toBe('win-unpacked/Ref Raven.exe')
})
