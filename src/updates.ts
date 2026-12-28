import type { Profile, Release, Channel, Library } from './types'
import type { OS } from './runtime'
import legacy from './v1-sources.json'
import { runtime } from './runtime'

export function builtIn(id: string): id is keyof typeof legacy {
  return Object.hasOwn(legacy, id)
}

function stableData(value: unknown): string | undefined {
  return JSON.stringify(value, (_, node) => {
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      return Object.fromEntries(
        Object.keys(node)
          .sort()
          .map((key) => [key, node[key]]),
      )
    }
    return node
  })
}

// Compare the actual fields, not object key order. Never discard edited source definitions.
export function migrate(lib: Library): Library {
  const apps = lib.apps.map((app) => {
    if (!builtIn(app.id) || app.channel || !app.source) return app
    const old: Profile['source'] = legacy[app.id]
    if (
      app.source.url === old.url &&
      app.source.script === old.script &&
      stableData(app.source.data) === stableData(old.data)
    ) {
      return { ...app, source: undefined, channel: 'official' as const }
    }
    return { ...app, channel: 'custom' as const }
  })
  return { ...lib, apps }
}

export function channelFor(app: Profile, os: OS = runtime.os): Channel {
  if (!builtIn(app.id)) return 'custom'
  if (app.channel === 'scoop' && os === 'windows') return 'scoop'
  if (app.source && (!app.channel || app.channel === 'custom')) return 'custom'
  return 'official'
}

export function mayCheck(app: Profile) {
  return app.versions.length > 0 && (channelFor(app) !== 'custom' || (!!app.source && !!app.checkCustom))
}

function parse(text: string) {
  const result =
    /^v?(\d+(?:\.\d+)*)(?:[-.]?(alpha|beta|pre|rc|preview|dev)[.-]?(\d*))?(?:-stable)?(?:\+[a-z0-9.-]+)?$/i.exec(
      text,
    )
  if (!result) return null
  return {
    parts: result[1].split('.').map((n) => BigInt(n)),
    pre: result[2]?.toLowerCase(),
    serial: BigInt(result[3] || 0),
  }
}

export function compareNumeric(a: string, b: string): number | null {
  const x = parse(a),
    y = parse(b)
  if (!x || !y) return null
  for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i++) {
    const diff = (x.parts[i] ?? 0n) - (y.parts[i] ?? 0n)
    if (diff !== 0n) return diff > 0n ? 1 : -1
  }
  const rank = (pre?: string) =>
    ['dev', 'alpha', 'beta', 'pre', 'preview', 'rc', 'stable'].indexOf(pre ?? 'stable')
  return rank(x.pre) - rank(y.pre) || Number(x.serial - y.serial)
}

function highest(items: { version: string }[], stableOnly: boolean) {
  let best: string | undefined
  for (const { version } of items) {
    const parsed = parse(version)
    if (parsed && !(stableOnly && parsed.pre) && (!best || compareNumeric(version, best)! > 0)) best = version
  }
  return best
}

export function updateFor(app: Profile, releases: Release[]) {
  const local = highest(app.versions, false)
  const newest = highest(releases, true)
  if (!local || !newest || compareNumeric(newest, local)! <= 0) return null
  return { local, newest }
}
