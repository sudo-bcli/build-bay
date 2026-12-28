import { ArrowRight, Download, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react'
import { version } from '../package.json'
import { Modal } from './dialogs'
import { usePreferences, useText } from './i18n'
import { setPreferences } from './preferences'
import type { SelfUpdate } from './useSelfUpdate'
import './self-update.css'

function errorMessage(code: string, t: ReturnType<typeof useText>) {
  switch (code) {
    case 'network':
      return t(
        '无法连接 GitHub，请检查网络后重试。',
        'Could not reach GitHub. Check your connection and try again.',
      )
    case 'invalid':
      return t('更新校验失败，已停止更新。', 'The update could not be verified. Update stopped.')
    case 'permission':
      return t(
        '无法写入程序目录，请检查权限或手动下载。',
        'Cannot write to the app folder. Check permissions or download manually.',
      )
    case 'changed':
      return t('可用版本已变更，请重新检查。', 'The release has changed. Check again.')
    case 'busy':
      return t('请等待当前操作完成后再试。', 'Wait for the current operation to finish and try again.')
    case 'unsupported':
      return t(
        '此版本不支持原地更新，请查看发行说明。',
        'This build cannot update in place. See the release notes.',
      )
    case 'open':
      return t(
        '无法打开浏览器。请访问 github.com/sudo-bcli/build-bay/releases。',
        'Could not open the browser. Visit github.com/sudo-bcli/build-bay/releases.',
      )
    default:
      return t(
        'Build Bay 更新失败，请重试或手动下载。',
        'Build Bay update failed. Try again or download manually.',
      )
  }
}

function mib(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(2) + ' MiB'
}

export function SelfUpdatePanel({
  update,
  place,
}: {
  update: SelfUpdate
  place: 'banner' | 'settings' | 'summary'
}) {
  const t = useText()
  const { selfUpdates } = usePreferences()
  const { native, release, checking, error, deferred, install, check, notes, later } = update
  const banner = place === 'banner'
  const settings = place === 'settings'
  if (!native || (banner && (!release || deferred))) return null
  return (
    <section
      className={banner ? 'self-banner' : 'self-panel'}
      aria-label={t('Build Bay 更新', 'Build Bay updates')}
    >
      <div className="self-heading">
        <div className="self-title" aria-live="polite">
          <strong>Build Bay</strong>
          <span>v{release?.current ?? version}</span>
          {checking ? (
            <span>
              <LoaderCircle className="spin" />
              {t('检查中…', 'Checking…')}
            </span>
          ) : release ? (
            <>
              <ArrowRight aria-hidden />
              <strong className="self-version">v{release.version}</strong>
              {release.portable && <span>{mib(release.size)}</span>}
            </>
          ) : (
            release === null &&
            !error && <span className="self-version">{t('已是最新版', 'Up to date')}</span>
          )}
        </div>
        {settings && (
          <button className="plain" disabled={checking} onClick={check}>
            <RefreshCw />
            {t('检查更新', 'Check for updates')}
          </button>
        )}
      </div>
      {(release || error) && (
        <div className="self-actions">
          <button className="plain" onClick={notes}>
            {error ? t('手动下载', 'Download manually') : t('发行说明', 'Release notes')}
            <ExternalLink />
          </button>
          {banner && (
            <button className="plain" onClick={later}>
              {t('稍后提醒', 'Later')}
            </button>
          )}
          {release?.portable &&
            (error === 'changed' || error === 'invalid' ? (
              <button className="primary" onClick={check} disabled={checking}>
                {t('重新检查', 'Check again')}
              </button>
            ) : (
              <button className="primary" onClick={install} disabled={checking}>
                <Download />
                {t('立即更新并重启', 'Update and restart')}
              </button>
            ))}
        </div>
      )}
      {error && <p role="alert">{errorMessage(error, t)}</p>}
      {settings && (
        <label className="checkline">
          <input
            type="checkbox"
            checked={selfUpdates}
            onChange={(e) => setPreferences({ selfUpdates: e.target.checked })}
          />
          {t('自动检查 Build Bay 更新', 'Check Build Bay automatically')}
        </label>
      )}
    </section>
  )
}

export function SelfUpdateProgress({ update }: { update: SelfUpdate }) {
  const t = useText()
  const { progress, release } = update
  if (!progress || !release) return null
  const { received, total } = progress
  const verifying = total > 0 && received >= total
  const label = verifying
    ? t('正在校验并准备重启…', 'Verifying the update and preparing to restart…')
    : t('正在下载更新…', 'Downloading the update…')
  return (
    <Modal title={t('正在更新 Build Bay', 'Updating Build Bay')} locked close={() => {}}>
      <div className="self-title">
        <LoaderCircle className="spin" />
        <span>v{release.current}</span>
        <ArrowRight />
        <strong className="self-version">v{release.version}</strong>
      </div>
      <progress aria-label={label} max={total} value={received} />
      <div className="between">
        <span role="status">{label}</span>
        {!verifying && (
          <span className="hint">
            {mib(received)} / {mib(total)}
          </span>
        )}
      </div>
      <p className="hint">
        {t(
          '更新完成后将自动重启 Build Bay，请勿关闭窗口。',
          'Build Bay will restart automatically. Keep this window open.',
        )}
      </p>
    </Modal>
  )
}
