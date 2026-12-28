import {
  ArrowRight,
  Box,
  Check,
  CircleAlert,
  Download,
  LoaderCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import type { Channel, Library, Profile, Release } from './types'
import { same } from './model'
import { builtIn, channelFor, mayCheck, updateFor } from './updates'
import { runtime, platformName } from './runtime'
import type { Result } from './useUpdates'
import type { ScoopInfo } from './host'
import { Modal } from './dialogs'

const channels: Record<Channel, string> = { official: '官网直下', scoop: 'Scoop', custom: '自定义' }
export function UpdateBanner({ app, result, view }: { app: Profile; result?: Result; view: () => void }) {
  if (!result) return null
  const update = updateFor(app, result.items)
  if (!update) return null
  return (
    <button className="update-banner" onClick={view} aria-live="polite">
      <Sparkles />
      <strong>发现新版 {update.newest}</strong>
      <span className="cut">
        {result.error ? '上次检查 · ' : ''}本机最高版本 {update.local}　·　{channels[channelFor(app)]}
      </span>
      <b>
        查看更新 <ArrowRight />
      </b>
    </button>
  )
}

export function Catalog({
  app,
  result,
  scoop,
  install,
  choose,
  refresh,
  configure,
}: {
  app: Profile
  result?: Result
  scoop?: ScoopInfo
  install: (item: Release) => void
  choose: (channel: Channel) => void
  refresh: () => void
  configure: () => void
}) {
  const current = channelFor(app)
  const official = builtIn(app.id)
  const available: Channel[] = official ? ['official'] : ['custom']
  if (official && runtime.os === 'windows') available.push('scoop')
  if (official && app.source) available.push('custom')
  const update = updateFor(app, result?.items ?? [])
  return (
    <>
      <div className="feedline">
        <div className="channels" role="group" aria-label="安装来源">
          {available.map((ch) => (
            <button key={ch} aria-pressed={ch === current} onClick={() => choose(ch)}>
              {channels[ch]}
              {ch === 'scoop' && scoop && !scoop.available ? ' · 未检测到' : ''}
            </button>
          ))}
        </div>
        <span className="cut">
          {platformName[runtime.os]} ·{' '}
          {runtime.arch === 'x86_64' ? 'x64' : runtime.arch === 'aarch64' ? 'ARM64' : runtime.arch}
        </span>
        <button onClick={refresh} disabled={result?.fetching}>
          <RefreshCw className={result?.fetching ? 'spin' : ''} /> 刷新
        </button>
      </div>
      {current === 'scoop' && (
        <p className="hint">显示本机 Scoop Extras 清单版本。更新清单后点刷新。执行前会再次确认。</p>
      )}
      {current === 'custom' && !app.source ? (
        <button className="secondary" onClick={configure}>
          配置版本源
        </button>
      ) : (
        <>
          {current === 'custom' && <p className="hint cut">{app.source?.url || '内嵌版本清单'}</p>}
          {result?.error && (
            <p role="alert">
              {result.error}
              {result.checked ? ' · 下方为上次检查结果' : ''}
            </p>
          )}
          {!result || (result.fetching && !result.checked) ? (
            <div className="center">
              <LoaderCircle className="spin" /> 正在检查版本
            </div>
          ) : !result.items.length && !result.error ? (
            <div className="center">没有找到可安装的版本</div>
          ) : (
            result.items.map((r) => {
              const present = app.versions.some((v) => same(v.version, r.version))
              const newer = update?.newest === r.version
              const label =
                r.kind === 'file'
                  ? '下载'
                  : r.kind === 'scoop'
                    ? r.installed
                      ? '通过 Scoop 更新'
                      : '通过 Scoop 安装'
                    : '安装'
              return (
                <div className={'release ' + (newer ? 'newest' : '')} key={r.version}>
                  <Box />
                  <strong>{r.version}</strong>
                  {newer && <em className="new-release">新版</em>}
                  <span className="cut" title={r.url}>
                    {r.kind === 'scoop' ? 'extras/' + app.id : new URL(r.url).hostname}
                  </span>
                  <button
                    className={newer ? 'primary' : 'secondary'}
                    disabled={present}
                    onClick={() => install(r)}
                  >
                    {present ? (
                      <>
                        <Check /> 已添加
                      </>
                    ) : (
                      <>
                        <Download /> {label}
                      </>
                    )}
                  </button>
                </div>
              )
            })
          )}
        </>
      )}
    </>
  )
}

export function UpdateSummary({
  library,
  get,
  checkAll,
  close,
  view,
}: {
  library: Library
  get: (app: Profile) => Result | undefined
  checkAll: () => void
  close: () => void
  view: (app: Profile) => void
}) {
  const relevant = library.apps.filter((app) => mayCheck(app) || !!get(app))
  return (
    <Modal title="软件更新" close={close} wide>
      <p className="hint">按各软件选择的来源检查。检查不会安装软件或更改当前版本。</p>
      {relevant.map((app) => {
        const result = get(app)
        const update = updateFor(app, result?.items ?? [])
        const status = result?.fetching
          ? '检查中…'
          : result?.error
            ? '检查失败'
            : update
              ? '发现新版 ' + update.newest
              : !result?.checked
                ? '尚未检查'
                : !result.items.length
                  ? '没有可用版本'
                  : '未发现更高的稳定版'
        return (
          <button key={app.id} className="summary-row" onClick={() => view(app)}>
            <strong className="cut">{app.name}</strong>
            <small>{channels[channelFor(app)]}</small>
            <span className={update ? 'highlight' : ''}>
              {result?.error && <CircleAlert />}
              {status}
            </span>
            <ArrowRight />
          </button>
        )
      })}
      {!relevant.length && <p>添加本地版本后即可检查更新。自定义源需在软件设置中单独启用。</p>}
      <footer>
        <button
          className="secondary"
          onClick={checkAll}
          disabled={!library.apps.some(mayCheck) || relevant.some((a) => get(a)?.fetching)}
        >
          <RefreshCw /> 重新检查
        </button>
        <button className="primary" onClick={close}>
          完成
        </button>
      </footer>
    </Modal>
  )
}
