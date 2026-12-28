import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CodeXml, Download, FolderOpen, X } from 'lucide-react'
import * as host from './host'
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
          <button className="icon" disabled={locked} onClick={close} aria-label="关闭">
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
  return (
    <footer>
      <button className="plain" type="button" onClick={close} disabled={disabled}>
        取消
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
  const [name, setName] = useState('')
  const [version, setVersion] = useState(build?.version ?? '')
  const [path, setPath] = useState(build?.path ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const title = app ? (build ? '编辑版本' : '添加本地版本') : '添加软件'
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
      setError(String(e))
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
      setError(String(err))
      setBusy(false)
    }
  }
  return (
    <Modal title={title} close={close}>
      <form onSubmit={submit}>
        {!app && (
          <label>
            软件名称
            <input
              autoFocus
              required
              maxLength={64}
              placeholder="例如 My Game"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <label>
          启动程序
          <div className="line">
            <input
              placeholder={'选择或粘贴本机 ' + entryLabel[runtime.os] + ' 路径'}
              value={path}
              required={!!app || !!version}
              onChange={(e) => setPath(e.target.value)}
            />
            <button className="secondary" type="button" onClick={browse}>
              <FolderOpen /> 浏览
            </button>
          </div>
        </label>
        <label>
          版本名
          <input
            maxLength={64}
            placeholder="例如 1.2.0 或 nightly"
            value={version}
            required={!!app || !!path}
            onChange={(e) => setVersion(e.target.value)}
          />
        </label>
        <p className="hint">
          {app
            ? '保存后只更新软件库记录，原始文件保持不变。'
            : '可以只填写名称，稍后再添加本地版本或在线版本源。'}
        </p>
        {error && <p role="alert">{error}</p>}
        <Actions close={close}>
          <button className="primary" disabled={busy}>
            {build ? '保存' : '添加'}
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
  const [name, setName] = useState(app.name)
  const [description, setDescription] = useState(app.description ?? '')
  const [cover, setCover] = useState(app.cover ?? 'explorer')
  const [tab, setTab] = useState(sourceTab)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [customCheck, setCustomCheck] = useState(app.checkCustom ?? false)
  const [url, setUrl] = useState(app.source?.url ?? '')
  const [inline, setInline] = useState(app.source?.data !== undefined)
  const [data, setData] = useState(JSON.stringify(app.source?.data ?? [], null, 2))
  const [script, setScript] = useState(app.source?.script ?? '')
  const [error, setError] = useState('')
  function getProfile() {
    let source: Source | undefined
    if (inline || url.trim() || script.trim()) {
      source = checkSource({ ...(inline ? { data: JSON.parse(data) } : { url: url.trim() }), script })
    }
    if (!name.trim()) throw new Error('请填写软件名称')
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
      description: description.trim(),
      cover,
      source,
      channel,
      checkCustom: !!source && customCheck,
    }
  }
  async function perform(action: 'save' | 'export' | 'test') {
    if (busy) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const p = getProfile()
      if (action === 'save') return await commit(p)
      if (action === 'test') {
        if (!p.source) throw new Error('请先填写版本源')
        const result = await host.releases(p)
        setStatus('解析成功，共 ' + result.length + ' 个版本' + (result[0] ? ' · ' + result[0].version : ''))
        return
      }
      if (await host.exportConfig(p)) setStatus('已导出配置')
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="软件设置" wide close={close}>
      <div className="subtabs">
        <button className={!tab ? 'on' : ''} onClick={() => setTab(false)}>
          基本信息
        </button>
        <button className={tab ? 'on' : ''} onClick={() => setTab(true)}>
          <CodeXml /> 版本源与脚本
        </button>
      </div>
      {!tab ? (
        <>
          <label>
            软件名称
            <input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            简介
            <input
              value={description}
              maxLength={100}
              placeholder="显示在封面下方"
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            封面
            <select value={cover} onChange={(e) => setCover(e.target.value as typeof cover)}>
              <option value="explorer">探险机器人</option>
              <option value="fox">森林白狐</option>
              <option value="knight">像素骑士</option>
            </select>
          </label>
          <p className="hint">
            ID　{app.id}
            <br />
            导出的 JSON 包含本机程序路径和脚本，分享前请检查内容。
          </p>
          <div className="between">
            <button className="secondary" onClick={() => perform('export')}>
              <Download /> 导出配置
            </button>
            <button className="warn" onClick={remove}>
              从软件库移除
            </button>
          </div>
        </>
      ) : (
        <>
          <label>
            自定义版本数据
            <select value={inline ? 'data' : 'url'} onChange={(e) => setInline(e.target.value === 'data')}>
              <option value="url">远程 JSON（HTTPS）</option>
              <option value="data">内嵌 JSON</option>
            </select>
          </label>
          {inline ? (
            <textarea
              aria-label="内嵌 JSON"
              className="code data"
              spellCheck={false}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          ) : (
            <input
              aria-label="版本源地址"
              placeholder="https://example.com/releases.json"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
          <label>
            JavaScript 转换脚本（可选）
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
            允许后台读取此自定义源并运行脚本
          </label>
          <p className="hint">
            {builtIn(app.id) && '官网和 Scoop 来源可在在线版本页切换。'}
            同步返回包含 version、url、sha256、executable
            的数组。脚本只能处理输入数据。测试会读取指定的版本源，不会安装程序。
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {tab && (
          <button className="secondary left" disabled={busy} onClick={() => perform('test')}>
            {busy ? '处理中' : '测试解析'}
          </button>
        )}
        {status && (
          <span role="status" className="success">
            {status}
          </span>
        )}
        <button className="plain" onClick={close}>
          取消
        </button>
        <button className="primary" disabled={busy} onClick={() => perform('save')}>
          保存设置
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
  error: string
}) {
  if (release.kind === 'scoop')
    return (
      <Modal
        title={(release.installed ? '通过 Scoop 更新' : '通过 Scoop 安装') + ' · ' + name}
        close={close}
        locked={!!progress}
      >
        <p>目标版本　{release.version}</p>
        <code>
          {release.installed ? 'scoop update ' + id : 'scoop install extras/' + id + ' --no-update-scoop'}
        </code>
        <p className="hint">
          将调用本机 Scoop。Scoop 可能刷新软件清单，修改此软件的 current
          指向、快捷方式及系统命令。实际版本可能随清单变化。已存在的目标版本只会登记。
        </p>
        {error && <p role="alert">{error}</p>}
        {progress ? (
          <p>正在等待 Scoop 完成，请勿关闭窗口…</p>
        ) : (
          <Actions close={close}>
            <button className="primary" onClick={start}>
              确认执行
            </button>
          </Actions>
        )}
      </Modal>
    )
  const file = release.kind === 'file'
  const mb = (n: number) => (n / 1048576).toFixed(1) + ' MB'
  return (
    <Modal title={(file ? '下载版本 ' : '安装版本 ') + release.version} close={close} locked={!!progress}>
      <p className="hint">
        {file
          ? '选择保存目录，校验完成后自行安装，再添加到本地版本。'
          : '仅安装你信任的发布者提供的文件。校验完成后需手动启动。'}
      </p>
      <label>
        下载地址<code>{release.url}</code>
      </label>
      {!file && (
        <label>
          启动程序<code>{release.executable}</code>
        </label>
      )}
      <label>
        SHA-256<code>{release.sha256}</code>
      </label>
      {error && <p role="alert">{error}</p>}
      {progress ? (
        <>
          <progress max={progress.total || 1} value={progress.total ? progress.received : undefined} />
          <p>
            {progress.stage === 'download' ? '正在下载' : file ? '校验通过，正在保存' : '校验通过，正在解压'}
            　{mb(progress.received)} {progress.total && ' / ' + mb(progress.total)}
          </p>
        </>
      ) : (
        <Actions close={close}>
          <button className="primary" onClick={start}>
            <Download /> {file ? '选择保存位置' : '确认安装'}
          </button>
        </Actions>
      )}
    </Modal>
  )
}
