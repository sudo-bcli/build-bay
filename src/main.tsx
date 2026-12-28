import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { listen } from '@tauri-apps/api/event'
import {
  ArrowDownToLine,
  BellRing,
  Check,
  ChevronDown,
  CircleAlert,
  CodeXml,
  Ellipsis,
  FileInput,
  FolderOpen,
  Layers3,
  LoaderCircle,
  PackageOpen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
} from 'lucide-react'
import * as host from './host'
import { add, detach, parseProfile, presets, same, setBuild, update, mergeScan } from './model'
import type { Library, Profile, LocalBuild, Release, Progress } from './types'
import { Actions, InstallDialog, LocalEditor, Modal, ProfileEditor } from './dialogs'
import { UpdateBanner, UpdateSummary, Catalog } from './UpdatesPanel'
import { useUpdates } from './useUpdates'
import { builtIn, channelFor, updateFor } from './updates'
import { runtime, entryLabel } from './runtime'
import './style.css'

type Popup =
  | 'addApp'
  | 'addBuild'
  | 'edit'
  | 'manage'
  | 'source'
  | 'remove'
  | 'detach'
  | 'prefs'
  | 'updates'
  | 'import'
  | 'install'
const origin = { Local: '手动添加', Scoop: 'Scoop', BuildBay: 'Build Bay' }

function AppIcon({ app }: { app: Profile }) {
  const [url, setUrl] = useState('')
  const version = app.selected
  useEffect(() => {
    let alive = true
    if (!version) {
      setUrl('')
      return
    }
    host
      .icon(app.id, version)
      .then(({ width, height, pixels }) => {
        if (!alive) return
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas
          .getContext('2d')
          ?.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0)
        setUrl(canvas.toDataURL())
      })
      .catch(() => {
        if (alive) setUrl('')
      })
    return () => {
      alive = false
    }
  }, [app.id, version, app.versions.find((b) => b.version === version)?.path])
  return url ? (
    <img className="appicon" alt="" src={url} />
  ) : (
    <span className={'initial ' + app.cover}>{app.name.slice(0, 1).toUpperCase()}</span>
  )
}

function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <PackageOpen />
      <p>{title}</p>
      {children}
    </div>
  )
}

function App() {
  const [lib, setLib] = useState<Library>()
  const [fatal, setFatal] = useState('')
  const [root, setRoot] = useState('')
  const [search, setSearch] = useState('')
  const [online, setOnline] = useState(false)
  const updates = useUpdates(lib, online)
  const [scoop, setScoop] = useState<host.ScoopInfo>()
  const [popup, setPopup] = useState<Popup>()
  const [menu, setMenu] = useState('')
  const [target, setTarget] = useState<LocalBuild>()
  const [pending, setPending] = useState<Profile>()
  const [release, setRelease] = useState<Release>()
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [problem, setProblem] = useState('')
  const searchBox = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const timer = useRef<number>(0)
  const writing = useRef(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    host
      .folder()
      .then(setRoot)
      .catch(() => {})
    host
      .initialize()
      .then((saved) => {
        setLib(saved)
        if (runtime.os === 'windows')
          host
            .info()
            .then(setScoop)
            .catch(() => {})
      })
      .catch((e) => setFatal(String(e)))
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenu('')
      if (e.ctrlKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchBox.current?.focus()
      }
    }
    function outside(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest('[data-menu]')) setMenu('')
    }
    document.addEventListener('keydown', key)
    document.addEventListener('click', outside)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('click', outside)
    }
  }, [])

  function notify(text: string) {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 3800)
  }
  function open(which?: Popup) {
    setMenu('')
    setProblem('')
    setPopup(which)
  }
  const close = () => open()
  if (!lib)
    return (
      <div className="center splash">
        {fatal ? (
          <>
            <CircleAlert />
            {fatal}
            <button className="secondary" onClick={() => location.reload()}>
              重试
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" /> 正在读取本地软件库
          </>
        )}
      </div>
    )
  const library = lib
  const app = library.apps.find((a) => a.id === library.active)
  const selected = app?.versions.find((v) => v.version === app.selected)
  const result = app && updates.get(app)
  const sourceReady = app && (builtIn(app.id) || app.source)
  const badges = library.apps.filter((a) => updateFor(a, updates.get(a)?.items ?? []))
  const available = presets().filter((a) => !library.apps.some((b) => same(a.id, b.id)))
  const matches = library.apps.filter((a) => a.name.toLowerCase().includes(search.trim().toLowerCase()))
  async function persist(next: Library) {
    if (writing.current) throw new Error('正在保存，请稍后再试')
    writing.current = true
    try {
      await host.save(next)
      setLib(next)
      if (next.active !== library.active) {
        setOnline(false)
        setSearch('')
        setMessage('')
      }
      close()
    } finally {
      writing.current = false
    }
  }
  async function commit(p: Profile) {
    await persist(update(library, p))
  }
  function change(next: Library) {
    persist(next).catch((e) => (popup ? setProblem(String(e)) : notify(String(e))))
  }
  function select(version: string) {
    if (app) change(update(library, { ...app, selected: version }))
  }
  async function activate(b: LocalBuild, folder = false) {
    if (!app || busy) return
    setBusy(true)
    try {
      await host.activate(app.id, b.version, folder)
      if (!folder) notify('已启动 ' + app.name + ' ' + b.version)
    } catch (e) {
      notify(String(e))
    } finally {
      setBusy(false)
    }
  }
  async function rescan() {
    if (!app || busy) return
    setBusy(true)
    try {
      const next = await host.scan(app)
      await commit(next)
      const count = next.versions.length - app.versions.length
      notify(count ? '发现 ' + count + ' 个新版本' : '已扫描 Scoop，未发现新版本')
    } catch (e) {
      notify(String(e))
    } finally {
      setBusy(false)
    }
  }
  async function importFile(file: File) {
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('配置不能超过 2 MiB')
      const p = parseProfile(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      add(library, p)
      setPending(p)
      open('import')
    } catch (e) {
      notify('导入失败 · ' + e)
    }
  }
  async function startInstall() {
    if (!app || !release || progress) return
    setProblem('')
    setProgress({ stage: 'download', received: 0, total: null })
    let off: (() => void) | undefined
    try {
      off = await listen<Progress>('install-progress', (e) => setProgress(e.payload))
      if (release.kind === 'scoop') {
        const versions = await host.scoopInstall(app.id, release.version)
        await commit({ ...mergeScan(app, versions), selected: release.version })
        setOnline(false)
        notify('已通过 Scoop 登记 ' + release.version)
        return
      }
      if (release.kind === 'file') {
        const path = await host.download(release)
        if (path) {
          close()
          notify('已校验并保存到 ' + path + '。完成安装后请添加本地版本。')
        }
        return
      }
      const build = await host.install(app.id, release)
      await commit(setBuild(app, build))
      setOnline(false)
      notify('安装完成，已选择 ' + build.version)
    } catch (e) {
      setProblem(String(e))
    } finally {
      off?.()
      setProgress(null)
    }
  }
  const softwareButton = (
    <button className="add-app" onClick={() => open('addApp')}>
      <Plus /> 添加软件
    </button>
  )
  const addBuild = (
    <button className="secondary" onClick={() => open('addBuild')}>
      <Plus /> 添加版本
    </button>
  )
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <img src="/buildbay.svg" alt="" />
          Build Bay
        </div>
        <div className="search">
          <Search />
          <input
            ref={searchBox}
            type="search"
            placeholder="搜索软件"
            aria-label="搜索软件"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {!search && <kbd>Ctrl K</kbd>}
        </div>
        <div className="caption">
          <Layers3 /> 软件库 <span>{library.apps.length}</span>
        </div>
        <nav>
          {matches.map((item) => (
            <button
              key={item.id}
              className={'app-entry ' + (item === app ? 'active' : '')}
              disabled={busy}
              onClick={() => change({ ...library, active: item.id })}
            >
              <AppIcon app={item} />
              <span className="cut">{item.name}</span>
              {badges.includes(item) ? (
                <span
                  className="badge"
                  title={'发现新版 ' + updateFor(item, updates.get(item)!.items)!.newest}
                >
                  有新版
                </span>
              ) : (
                <span className="count">{item.versions.length}</span>
              )}
            </button>
          ))}
          {search && !matches.length && <p className="hint">没有匹配的软件</p>}
          {softwareButton}
        </nav>
        <div className="tools">
          <button
            onClick={() => {
              open('updates')
              updates.checkAll()
            }}
          >
            <BellRing /> 检查更新
            {badges.length > 0 && <span className="badge">{badges.length}</span>}
          </button>
          <input
            hidden
            type="file"
            ref={fileInput}
            accept=".json"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void importFile(f)
            }}
          />
          <button onClick={() => fileInput.current?.click()}>
            <FileInput /> 导入配置
          </button>
          <button onClick={() => open('prefs')}>
            <Settings /> 设置 <small>v0.2.0</small>
          </button>
        </div>
      </aside>
      {!app ? (
        <Empty title="软件库是空的">{softwareButton}</Empty>
      ) : (
        <main key={app.id}>
          <section className={'hero ' + (app.cover ?? 'explorer')}>
            <div className="hero-img"></div>
            <button className="settings" onClick={() => open('manage')}>
              <SlidersHorizontal /> 软件设置
            </button>
            <div className="identity">
              <h1 className="cut" title={app.name}>
                {app.name}
              </h1>
              {app.description && (
                <p className="cut" title={app.description}>
                  {app.description}
                </p>
              )}
            </div>
            <div className="hero-actions">
              {selected ? (
                <>
                  <div className="launcher" data-menu>
                    <button
                      className="launch"
                      onClick={() => activate(selected)}
                      disabled={busy}
                      title={selected.path}
                    >
                      <Play fill="currentColor" /> 启动
                    </button>
                    <button
                      className="switch"
                      aria-label="切换版本"
                      onClick={() => setMenu(menu === 'choose' ? '' : 'choose')}
                    >
                      <span className="cut">{selected.version}</span>
                      <ChevronDown />
                    </button>
                    {menu === 'choose' && (
                      <div className="menu choices">
                        {app.versions.map((b) => (
                          <button key={b.version} onClick={() => select(b.version)}>
                            <span className="cut">{b.version}</span>
                            {b === selected && <Check />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    className="folder"
                    title="打开当前版本文件夹"
                    aria-label="打开当前版本文件夹"
                    onClick={() => activate(selected, true)}
                  >
                    <FolderOpen />
                  </button>
                </>
              ) : (
                <button
                  className="primary"
                  onClick={() => (sourceReady ? setOnline(true) : open('addBuild'))}
                >
                  {sourceReady ? (
                    <>
                      <ArrowDownToLine /> 获取版本
                    </>
                  ) : (
                    <>
                      <Plus /> 添加本地版本
                    </>
                  )}
                </button>
              )}
            </div>
          </section>
          {!online && <UpdateBanner app={app} result={result} view={() => setOnline(true)} />}
          <section className="pane">
            <header className="tabs">
              <button className={!online ? 'on' : ''} onClick={() => setOnline(false)}>
                本地版本 <span>{app.versions.length}</span>
              </button>
              <button className={online ? 'on' : ''} onClick={() => setOnline(true)}>
                在线版本
              </button>
              <div className="actions">
                {!online && runtime.os === 'windows' && app.scan && (
                  <button className="plain" title="扫描本机 Scoop 软件目录" disabled={busy} onClick={rescan}>
                    <RefreshCw /> 重新扫描
                  </button>
                )}
                {online ? (
                  <button className="secondary" onClick={() => open('source')}>
                    <CodeXml /> 版本源
                  </button>
                ) : (
                  addBuild
                )}
              </div>
            </header>
            {online ? (
              <div className="catalog">
                <Catalog
                  app={app}
                  result={result}
                  scoop={scoop}
                  refresh={() => {
                    void updates.check(app)
                    if (runtime.os === 'windows')
                      void host
                        .info()
                        .then(setScoop)
                        .catch(() => {})
                  }}
                  choose={(channel) => {
                    if (channel !== channelFor(app)) change(update(library, { ...app, channel }))
                  }}
                  install={(r) => {
                    setRelease(r)
                    open('install')
                  }}
                  configure={() => open('source')}
                />
              </div>
            ) : app.versions.length ? (
              <div className="list">
                <div className="grid head">
                  <span>版本</span>
                  <span>来源</span>
                  <span>启动路径</span>
                  <span>操作</span>
                </div>
                <div className="rows" onScroll={() => setMenu('')}>
                  {app.versions.map((b) => (
                    <div className={'grid row ' + (b === selected ? 'current' : '')} key={b.version}>
                      <button
                        className="version"
                        onClick={() => select(b.version)}
                        aria-pressed={b === selected}
                        title={'选择 ' + b.version}
                      >
                        <span className="radio"></span>
                        <span className="cut">{b.version}</span>
                        {b === selected && <em>当前</em>}
                      </button>
                      <span className="provider">{origin[b.origin]}</span>
                      <button className="filepath" title={b.path} onClick={() => activate(b, true)}>
                        <span className="cut">{b.path}</span>
                      </button>
                      <div className="ops">
                        <button
                          className="icon"
                          aria-label={'打开文件夹 ' + b.version}
                          title="打开文件夹"
                          onClick={() => activate(b, true)}
                        >
                          <FolderOpen />
                        </button>
                        <button
                          className="icon"
                          data-menu
                          aria-label={'更多操作 ' + b.version}
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect()
                            const y = rect.bottom + 148 > window.innerHeight ? rect.top - 140 : rect.bottom
                            document.documentElement.style.setProperty('--pop-y', y + 'px')
                            document.documentElement.style.setProperty('--pop-x', rect.right + 'px')
                            setTarget(b)
                            setMenu(menu === 'row' + b.version ? '' : 'row' + b.version)
                          }}
                        >
                          <Ellipsis />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <Empty title="尚未添加本地版本">
                <button className="plain" onClick={() => open('addBuild')}>
                  选择本机{entryLabel[runtime.os]}文件
                </button>
              </Empty>
            )}
          </section>
        </main>
      )}
      {menu.startsWith('row') && target && (
        <div className="menu more" data-menu>
          <button
            onClick={() => {
              setMenu('')
              void activate(target)
            }}
          >
            启动此版本
          </button>
          <button onClick={() => open('edit')}>编辑版本</button>
          <button className="warn" onClick={() => open('detach')}>
            解除关联
          </button>
        </div>
      )}
      {(popup === 'addApp' || popup === 'addBuild' || popup === 'edit') && (
        <LocalEditor
          app={popup === 'addApp' ? undefined : app}
          build={popup === 'edit' ? target : undefined}
          commit={async (p) => {
            await persist(popup === 'addApp' ? add(library, p) : update(library, p))
            setOnline(false)
          }}
          close={close}
        />
      )}
      {(popup === 'manage' || popup === 'source') && app && (
        <ProfileEditor
          app={app}
          close={close}
          commit={commit}
          remove={() => open('remove')}
          sourceTab={popup === 'source'}
        />
      )}
      {popup === 'updates' && (
        <UpdateSummary
          library={library}
          get={updates.get}
          checkAll={updates.checkAll}
          close={close}
          view={async (item) => {
            try {
              await persist({ ...library, active: item.id })
              setOnline(true)
            } catch (e) {
              notify(String(e))
            }
          }}
        />
      )}
      {popup === 'prefs' && (
        <Modal title="设置" close={close}>
          <label className="checkline">
            <input
              type="checkbox"
              checked={library.autoCheck !== false}
              onChange={async (e) => {
                const next = { ...library, autoCheck: e.target.checked }
                if (writing.current) return
                writing.current = true
                setLib(next)
                try {
                  await host.save(next)
                } catch (e) {
                  setLib(library)
                  setProblem(String(e))
                } finally {
                  writing.current = false
                }
              }}
            />
            自动检查软件更新
          </label>
          <p className="hint">
            启动后及每 6 小时检查已安装软件。仅提示新版，不自动安装。自定义源需在软件设置里单独开启。
          </p>
          <label>
            软件库目录<code>{root}</code>
          </label>
          <p className="hint">配置保存在 library.json，托管版本保存在 packages。外部安装的程序保留在原位。</p>
          <label>恢复内置软件</label>
          {available.length ? (
            available.map((a) => (
              <button
                key={a.id}
                className="secondary"
                onClick={() =>
                  host
                    .scan(a)
                    .then((p) => change(add(library, p)))
                    .catch((e) => setProblem(String(e)))
                }
              >
                <Plus /> {a.name}
              </button>
            ))
          ) : (
            <p className="hint">全部内置软件均在库中。可以在软件设置里移除不需要的条目。</p>
          )}
          {problem && <p role="alert">{problem}</p>}
          <footer>
            <button className="primary" onClick={close}>
              完成
            </button>
          </footer>
        </Modal>
      )}
      {popup === 'import' && pending && (
        <Modal title="导入软件配置" close={close}>
          <h3>{pending.name}</h3>
          <div className="hint">
            {pending.versions.length} 个本地版本{pending.source?.script && ' · 包含自定义脚本'}
          </div>
          {pending.source && <code>{pending.source.url ?? '内嵌 JSON'}</code>}
          <p>仅导入可信配置。导入时不会联网或运行程序。打开在线版本时将读取版本源并运行配置的转换脚本。</p>
          {problem && <p role="alert">{problem}</p>}
          <Actions close={close}>
            <button className="primary" onClick={() => change(add(library, pending))}>
              确认导入
            </button>
          </Actions>
        </Modal>
      )}
      {(popup === 'remove' || popup === 'detach') && app && (
        <Modal title={popup === 'remove' ? '移除软件' : '解除版本关联'} close={close}>
          <p>
            确认从软件库移除 {app.name} {popup === 'detach' ? target?.version : '及全部版本记录'}
            ？磁盘中的文件将保留。
          </p>
          {problem && <p role="alert">{problem}</p>}
          <Actions close={close}>
            <button
              className="danger"
              onClick={() => {
                if (popup === 'detach' && target) return change(update(library, detach(app, target.version)))
                const apps = library.apps.filter((a) => a !== app)
                change({ ...library, apps, active: apps[0]?.id ?? '' })
              }}
            >
              确认移除
            </button>
          </Actions>
        </Modal>
      )}
      {popup === 'install' && release && (
        <InstallDialog
          name={app?.name ?? ''}
          id={app?.id ?? ''}
          release={release}
          progress={progress}
          error={problem}
          close={close}
          start={startInstall}
        />
      )}
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
