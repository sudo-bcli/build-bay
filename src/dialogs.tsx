import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CodeXml, Download, FolderOpen, X } from 'lucide-react'
import * as host from './host'
import { asFailure, descriptionFor, errorText, useText } from './i18n'
import { LocalizedError } from './messages'
import { runtime, entryLabel } from './runtime'
import { builtIn } from './updates'
import { checkSource, parseProfile, setBuild } from './model'
import type { LocalBuild, Profile, Progress, Release, Source } from './types'

export function Modal({
  title,
  close,
  children,
  wide,
  locked,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
  locked?: boolean
}) {
  const t = useText()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !locked) close()
      }}
    >
      <div className="modal">
        <header>
          <h2>{title}</h2>
          <button className="icon" disabled={locked} onClick={close} aria-label={t('关闭', 'Close')}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Actions({
  close,
  children,
  disabled,
}: {
  close: () => void
  children: ReactNode
  disabled?: boolean
}) {
  const t = useText()
  return (
    <footer>
      <button className="plain" type="button" onClick={close} disabled={disabled}>
        {t('取消', 'Cancel')}
      </button>
      {children}
    </footer>
  )
}

export function LocalEditor({
  app,
  build,
  commit,
  close,
}: {
  app?: Profile
  build?: LocalBuild
  commit: (p: Profile) => Promise<void>
  close: () => void
}) {
  const t = useText()
  const [name, setName] = useState('')
  const [version, setVersion] = useState(build?.version ?? '')
  const [path, setPath] = useState(build?.path ?? '')
  const [error, setError] = useState<string | Error>('')
  const [busy, setBusy] = useState(false)
  const title = app
    ? build
      ? t('编辑版本', 'Edit version')
      : t('添加本地版本', 'Add local version')
    : t('添加软件', 'Add software')
  async function browse() {
    try {
      const value = await host.browse()
      if (value) {
        setPath(value)
        if (!name)
          setName(
            value
              .split(/[\\/]/)
              .pop()!
              .replace(/\.(exe|app|appimage)$/i, ''),
          )
      }
    } catch (e) {
      setError(asFailure(e))
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const profile = app ?? parseProfile({ id: 'app-' + crypto.randomUUID(), name })
      const local = path.trim().replace(/^"|"$/g, '')
      const item: LocalBuild = {
        version: version.trim(),
        path: local,
        origin: local === build?.path ? build.origin : 'Local',
      }
      await commit(!app && !local && !version.trim() ? profile : setBuild(profile, item, build?.version))
    } catch (err) {
      setError(asFailure(err))
      setBusy(false)
    }
  }
  return (
    <Modal title={title} close={close}>
      <form
        onSubmit={submit}
        onInvalid={(e) => {
          // WebView validation bubbles use the OS language even with an app override.
          e.preventDefault()
          const field = e.currentTarget.querySelector<HTMLInputElement>('input:invalid')
          if (field !== e.target) return
          field.focus()
          if (field.name === 'appName') setError(new LocalizedError('请填写软件名称', 'Enter an app name.'))
          else if (field.name === 'path')
            setError(new LocalizedError('请选择启动程序', 'Choose an executable.'))
          else setError(new LocalizedError('请填写版本名', 'Enter a version.'))
        }}
      >
        {!app && (
          <label>
            {t('软件名称', 'App name')}
            <input
              autoFocus
              name="appName"
              required
              maxLength={64}
              placeholder={t('例如 My Game', 'e.g. My Game')}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <label>
          {t('启动程序', 'Executable')}
          <div className="line">
            <input
              name="path"
              placeholder={t(
                '选择或粘贴本机 ' + entryLabel[runtime.os] + ' 路径',
                'Choose or paste a local ' + entryLabel[runtime.os] + ' path',
              )}
              value={path}
              required={!!app || !!version}
              onChange={(e) => setPath(e.target.value)}
            />
            <button className="secondary" type="button" onClick={browse}>
              <FolderOpen /> {t('浏览', 'Browse')}
            </button>
          </div>
        </label>
        <label>
          {t('版本名', 'Version')}
          <input
            name="version"
            maxLength={64}
            placeholder={t('例如 1.2.0 或 nightly', 'e.g. 1.2.0 or nightly')}
            value={version}
            required={!!app || !!path}
            onChange={(e) => setVersion(e.target.value)}
          />
        </label>
        <p className="hint">
          {app
            ? t(
                '保存后只更新软件库记录，原始文件保持不变。',
                'Saving updates the library and leaves your files in place.',
              )
            : t(
                '可以只填写名称，稍后再添加本地版本或在线版本源。',
                'You can start with a name and add local versions or a release source later.',
              )}
        </p>
        {error && <p role="alert">{errorText(error)}</p>}
        <Actions close={close}>
          <button className="primary" disabled={busy}>
            {build ? t('保存', 'Save') : t('添加', 'Add')}
          </button>
        </Actions>
      </form>
    </Modal>
  )
}

export function ProfileEditor({
  app,
  close,
  commit,
  remove,
  sourceTab,
}: {
  app: Profile
  close: () => void
  commit: (p: Profile) => Promise<void>
  remove: () => void
  sourceTab: boolean
}) {
  const t = useText()
  const [name, setName] = useState(app.name)
  // A translated preset description is for display only until the user edits it.
  const [editedDescription, setEditedDescription] = useState<string>()
  const [cover, setCover] = useState(app.cover ?? 'explorer')
  const [tab, setTab] = useState(sourceTab)
  const [status, setStatus] = useState<'exported' | { count: number; first?: string }>()
  const [busy, setBusy] = useState(false)
  const [customCheck, setCustomCheck] = useState(app.checkCustom ?? false)
  const [url, setUrl] = useState(app.source?.url ?? '')
  const [inline, setInline] = useState(app.source?.data !== undefined)
  const [data, setData] = useState(JSON.stringify(app.source?.data ?? [], null, 2))
  const [script, setScript] = useState(app.source?.script ?? '')
  const [error, setError] = useState<string | Error>('')
  function getProfile() {
    let source: Source | undefined
    if (inline || url.trim() || script.trim()) {
      source = checkSource({ ...(inline ? { data: JSON.parse(data) } : { url: url.trim() }), script })
    }
    if (!name.trim()) throw new LocalizedError('请填写软件名称', 'Enter an app name.')
    const switched =
      tab &&
      source &&
      (inline !== (app.source?.data !== undefined) ||
        JSON.stringify(source.data) !== JSON.stringify(app.source?.data) ||
        script !== (app.source?.script ?? '') ||
        url !== (app.source?.url ?? ''))
    const channel: Profile['channel'] = switched
      ? 'custom'
      : !source && app.channel === 'custom'
        ? 'official'
        : app.channel
    return {
      ...app,
      name: name.trim(),
      description: editedDescription === undefined ? app.description : editedDescription.trim(),
      cover,
      source,
      channel,
      checkCustom: !!source && customCheck,
    }
  }
  async function perform(action: 'save' | 'export' | 'test') {
    if (busy) return
    setBusy(true)
    setStatus(undefined)
    setError('')
    try {
      const p = getProfile()
      if (action === 'save') return await commit(p)
      if (action === 'test') {
        if (!p.source) throw new LocalizedError('请先填写版本源', 'Enter a release source first.')
        const result = await host.releases(p)
        setStatus({ count: result.length, first: result[0]?.version })
        return
      }
      if (await host.exportConfig(p)) setStatus('exported')
    } catch (e) {
      setError(asFailure(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={t('软件设置', 'App settings')} wide close={close}>
      <div className="subtabs">
        <button className={!tab ? 'on' : ''} onClick={() => setTab(false)}>
          {t('基本信息', 'General')}
        </button>
        <button className={tab ? 'on' : ''} onClick={() => setTab(true)}>
          <CodeXml /> {t('版本源与脚本', 'Sources and scripts')}
        </button>
      </div>
      {!tab ? (
        <>
          <label>
            {t('软件名称', 'App name')}
            <input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            {t('简介', 'Description')}
            <input
              value={editedDescription ?? descriptionFor(app)}
              maxLength={100}
              placeholder={t('显示在封面下方', 'Shown under the app name')}
              onChange={(e) => setEditedDescription(e.target.value)}
            />
          </label>
          <label>
            {t('封面', 'Cover art')}
            <select value={cover} onChange={(e) => setCover(e.target.value as typeof cover)}>
              <option value="explorer">{t('探险机器人', 'Robot explorer')}</option>
              <option value="fox">{t('森林白狐', 'Forest fox')}</option>
              <option value="knight">{t('像素骑士', 'Pixel knight')}</option>
            </select>
          </label>
          <p className="hint">
            ID　{app.id}
            <br />
            {t(
              '导出的 JSON 包含本机程序路径和脚本，分享前请检查内容。',
              'Review local paths and scripts in the exported JSON before sharing it.',
            )}
          </p>
          <div className="between">
            <button className="secondary" onClick={() => perform('export')}>
              <Download /> {t('导出配置', 'Export profile')}
            </button>
            <button className="warn" onClick={remove}>
              {t('从软件库移除', 'Remove from library')}
            </button>
          </div>
        </>
      ) : (
        <>
          <label>
            {t('自定义版本数据', 'Custom release data')}
            <select value={inline ? 'data' : 'url'} onChange={(e) => setInline(e.target.value === 'data')}>
              <option value="url">{t('远程 JSON（HTTPS）', 'Remote JSON (HTTPS)')}</option>
              <option value="data">{t('内嵌 JSON', 'Inline JSON')}</option>
            </select>
          </label>
          {inline ? (
            <textarea
              aria-label={t('内嵌 JSON', 'Inline JSON')}
              className="code data"
              spellCheck={false}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          ) : (
            <input
              aria-label={t('版本源地址', 'Release source URL')}
              placeholder="https://example.com/releases.json"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
          <label>
            {t('JavaScript 转换脚本（可选）', 'JavaScript transform (optional)')}
            <textarea
              spellCheck={false}
              className="code"
              placeholder="function getVersions(data) { return data }"
              value={script}
              onChange={(e) => setScript(e.target.value)}
            />
          </label>
          <label className="checkline">
            <input type="checkbox" checked={customCheck} onChange={(e) => setCustomCheck(e.target.checked)} />
            {t('允许后台读取此自定义源并运行脚本', 'Allow background checks and scripts for this source')}
          </label>
          <p className="hint">
            {builtIn(app.id) &&
              runtime.os === 'windows' &&
              t(
                '官网和 Scoop 来源可在在线版本页切换。',
                'Switch between Official and Scoop in Online versions. ',
              )}
            {t(
              '同步返回包含 version、url、sha256、executable 的数组。脚本只能处理输入数据。测试会读取指定的版本源，不会安装程序。',
              'Use a synchronous function that returns an array of objects with version, url, sha256 and executable. Scripts can only process the supplied data. Testing reads the source without installing anything.',
            )}
          </p>
        </>
      )}
      {error && <p role="alert">{errorText(error)}</p>}
      <footer>
        {tab && (
          <button className="secondary left" disabled={busy} onClick={() => perform('test')}>
            {busy ? t('处理中', 'Working…') : t('测试解析', 'Test parsing')}
          </button>
        )}
        {status && (
          <span role="status" className="success">
            {status === 'exported'
              ? t('已导出配置', 'Profile exported')
              : t(
                  '解析成功，共 ' + status.count + ' 个版本',
                  status.count === 1 ? 'Parsed 1 version' : 'Parsed ' + status.count + ' versions',
                ) + (status.first ? ' · ' + status.first : '')}
          </span>
        )}
        <button className="plain" onClick={close}>
          {t('取消', 'Cancel')}
        </button>
        <button className="primary" disabled={busy} onClick={() => perform('save')}>
          {t('保存设置', 'Save settings')}
        </button>
      </footer>
    </Modal>
  )
}

export function InstallDialog({
  name,
  id,
  release,
  progress,
  close,
  start,
  error,
}: {
  name: string
  id: string
  release: Release
  progress: Progress | null
  close: () => void
  start: () => void
  error: string | Error
}) {
  const t = useText()
  if (release.kind === 'scoop')
    return (
      <Modal
        title={
          (release.installed
            ? t('通过 Scoop 更新', 'Update via Scoop')
            : t('通过 Scoop 安装', 'Install via Scoop')) +
          ' · ' +
          name
        }
        close={close}
        locked={!!progress}
      >
        <p>
          {t('目标版本', 'Target version')}　{release.version}
        </p>
        <code>
          {release.installed ? 'scoop update ' + id : 'scoop install extras/' + id + ' --no-update-scoop'}
        </code>
        <p className="hint">
          {t(
            '将调用本机 Scoop。Scoop 可能刷新软件清单，修改此软件的 current 指向、快捷方式及系统命令。实际版本可能随清单变化。已存在的目标版本只会登记。',
            'Scoop may refresh its manifests and change the current link, shortcuts and system commands for this app. The installed version may change with the manifest. If the target version is already present, Build Bay just adds it to your library.',
          )}
        </p>
        {error && <p role="alert">{errorText(error)}</p>}
        {progress ? (
          <p role="status">
            {t('正在等待 Scoop 完成，请勿关闭窗口…', 'Keep this window open while Scoop finishes…')}
          </p>
        ) : (
          <Actions close={close}>
            <button className="primary" onClick={start}>
              {t('确认执行', 'Run Scoop')}
            </button>
          </Actions>
        )}
      </Modal>
    )
  const file = release.kind === 'file'
  const mib = (n: number) => (n / 1048576).toFixed(1) + ' MiB'
  const stage =
    progress?.stage === 'download'
      ? t('正在下载', 'Downloading')
      : file
        ? t('校验通过，正在保存', 'Verified, saving')
        : t('校验通过，正在解压', 'Verified, extracting')
  return (
    <Modal
      title={
        (file ? t('下载版本 ', 'Download version ') : t('安装版本 ', 'Install version ')) + release.version
      }
      close={close}
      locked={!!progress}
    >
      <p className="hint">
        {file
          ? t(
              '选择保存目录，校验完成后自行安装，再添加到本地版本。',
              'Choose where to save the file. After verification, install it and add it to Local versions.',
            )
          : t(
              '仅安装你信任的发布者提供的文件。校验完成后需手动启动。',
              'Only install files from publishers you trust. Launch the app manually after verification.',
            )}
      </p>
      <label>
        {t('下载地址', 'Download URL')}
        <code>{release.url}</code>
      </label>
      {!file && (
        <label>
          {t('启动程序', 'Executable')}
          <code>{release.executable}</code>
        </label>
      )}
      <label>
        SHA-256<code>{release.sha256}</code>
      </label>
      {error && <p role="alert">{errorText(error)}</p>}
      {progress ? (
        <>
          <progress
            aria-label={stage}
            max={progress.total || 1}
            value={progress.total ? progress.received : undefined}
          />
          <p>
            {stage}　{mib(progress.received)}
            {progress.total ? ' / ' + mib(progress.total) : ''}
          </p>
        </>
      ) : (
        <Actions close={close}>
          <button className="primary" onClick={start}>
            <Download /> {file ? t('选择保存位置', 'Choose location') : t('确认安装', 'Confirm installation')}
          </button>
        </Actions>
      )}
    </Modal>
  )
}
