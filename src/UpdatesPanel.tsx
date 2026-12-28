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
import type { SelfUpdate } from './useSelfUpdate'
import { SelfUpdatePanel } from './SelfUpdatePanel'
import type { ScoopInfo } from './host'
import { Modal } from './dialogs'
import { errorText, useText } from './i18n'

function channelName(channel: Channel, t: ReturnType<typeof useText>) {
  if (channel === 'official') return t('官网直下', 'Official')
  if (channel === 'custom') return t('自定义', 'Custom')
  return 'Scoop'
}

export function UpdateBanner({ app, result, view }: { app: Profile; result?: Result; view: () => void }) {
  const t = useText()
  if (!result) return null
  const update = updateFor(app, result.items)
  if (!update) return null
  return (
    <button className="update-banner" onClick={view} aria-live="polite">
      <Sparkles />
      <strong>
        {t('发现新版', 'New version')} {update.newest}
      </strong>
      <span className="cut">
        {result.error ? t('上次检查 · ', 'Last check · ') : ''}
        {t('本机最高版本', 'Latest installed')} {update.local} · {channelName(channelFor(app), t)}
      </span>
      <b>
        {t('查看更新', 'View update')} <ArrowRight />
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
  const t = useText()
  const current = channelFor(app)
  const official = builtIn(app.id)
  const available: Channel[] = official ? ['official'] : ['custom']
  if (official && runtime.os === 'windows') available.push('scoop')
  if (official && app.source) available.push('custom')
  const update = updateFor(app, result?.items ?? [])
  return (
    <>
      <div className="feedline">
        <div className="channels" role="group" aria-label={t('安装来源', 'Installation source')}>
          {available.map((ch) => (
            <button key={ch} aria-pressed={ch === current} onClick={() => choose(ch)}>
              {channelName(ch, t)}
              {ch === 'scoop' && scoop && !scoop.available ? t(' · 未检测到', ' · Not found') : ''}
            </button>
          ))}
        </div>
        <span className="cut">
          {platformName[runtime.os]} ·{' '}
          {runtime.arch === 'x86_64' ? 'x64' : runtime.arch === 'aarch64' ? 'ARM64' : runtime.arch}
        </span>
        <button onClick={refresh} disabled={result?.fetching}>
          <RefreshCw className={result?.fetching ? 'spin' : ''} /> {t('刷新', 'Refresh')}
        </button>
      </div>
      {current === 'scoop' && (
        <p className="hint">
          {t(
            '显示本机 Scoop Extras 清单版本。更新清单后点刷新。执行前会再次确认。',
            'This list uses your local Scoop Extras manifests. Refresh after updating them. You can review the command before it runs.',
          )}
        </p>
      )}
      {current === 'custom' && !app.source ? (
        <button className="secondary" onClick={configure}>
          {t('配置版本源', 'Set up release source')}
        </button>
      ) : (
        <>
          {current === 'custom' && (
            <p className="hint cut">{app.source?.url || t('内嵌版本清单', 'Inline release list')}</p>
          )}
          {result?.error && (
            <p role="alert">
              {errorText(result.error)}
              {result.checked ? t(' · 下方为上次检查结果', ' · Showing the last successful check') : ''}
            </p>
          )}
          {!result || (result.fetching && !result.checked) ? (
            <div className="center">
              <LoaderCircle className="spin" /> {t('正在检查版本', 'Checking for versions…')}
            </div>
          ) : !result.items.length && !result.error ? (
            <div className="center">{t('没有找到可安装的版本', 'No compatible versions found')}</div>
          ) : (
            result.items.map((r) => {
              const present = app.versions.some((v) => same(v.version, r.version))
              const newer = update?.newest === r.version
              const label =
                r.kind === 'file'
                  ? t('下载', 'Download')
                  : r.kind === 'scoop'
                    ? r.installed
                      ? t('通过 Scoop 更新', 'Update via Scoop')
                      : t('通过 Scoop 安装', 'Install via Scoop')
                    : t('安装', 'Install')
              return (
                <div className={'release ' + (newer ? 'newest' : '')} key={r.version}>
                  <Box />
                  <strong>{r.version}</strong>
                  {newer && <em className="new-release">{t('新版', 'New')}</em>}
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
                        <Check /> {t('已添加', 'Added')}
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
  selfUpdate,
  close,
  view,
}: {
  library: Library
  get: (app: Profile) => Result | undefined
  checkAll: () => void
  selfUpdate: SelfUpdate
  close: () => void
  view: (app: Profile) => void
}) {
  const t = useText()
  const relevant = library.apps.filter((app) => mayCheck(app) || !!get(app))
  return (
    <Modal title={t('软件更新', 'Software updates')} close={close} wide>
      <SelfUpdatePanel update={selfUpdate} place="summary" />
      <p className="hint">
        {t(
          '按各软件选择的来源检查。检查不会安装软件或更改当前版本。',
          'Each app uses its selected source. Checking leaves your installed and selected versions unchanged.',
        )}
      </p>
      {relevant.map((app) => {
        const result = get(app)
        const update = updateFor(app, result?.items ?? [])
        const status = result?.fetching
          ? t('检查中…', 'Checking…')
          : result?.error
            ? t('检查失败', 'Check failed')
            : update
              ? t('发现新版 ', 'New version ') + update.newest
              : !result?.checked
                ? t('尚未检查', 'Not checked yet')
                : !result.items.length
                  ? t('没有可用版本', 'No versions available')
                  : t('未发现更高的稳定版', 'No newer stable release found')
        return (
          <button key={app.id} className="summary-row" onClick={() => view(app)}>
            <strong className="cut">{app.name}</strong>
            <small>{channelName(channelFor(app), t)}</small>
            <span className={update ? 'highlight' : ''}>
              {result?.error && <CircleAlert />}
              {status}
            </span>
            <ArrowRight />
          </button>
        )
      })}
      {!relevant.length && (
        <p>
          {t(
            '添加本地版本后即可检查对应软件的更新。自定义源需在软件设置中单独启用。',
            'Add a local version to check for app updates. For custom sources, enable background checks in App settings.',
          )}
        </p>
      )}
      <footer>
        <button
          className="secondary"
          onClick={checkAll}
          disabled={
            selfUpdate.checking ||
            (!selfUpdate.native && !library.apps.some(mayCheck)) ||
            relevant.some((a) => get(a)?.fetching)
          }
        >
          <RefreshCw /> {t('重新检查', 'Check again')}
        </button>
        <button className="primary" onClick={close}>
          {t('完成', 'Done')}
        </button>
      </footer>
    </Modal>
  )
}
