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
import { version as appVersion } from '../package.json'
import * as host from './host'
import { add, detach, parseProfile, presets, same, setBuild, update, mergeScan } from './model'
import type { Library, Profile, LocalBuild, Release, Progress } from './types'
import { Actions, InstallDialog, LocalEditor, Modal, ProfileEditor } from './dialogs'
import { UpdateBanner, UpdateSummary, Catalog } from './UpdatesPanel'
import { useUpdates } from './useUpdates'
import { useSelfUpdate } from './useSelfUpdate'
import { SelfUpdatePanel, SelfUpdateProgress } from './SelfUpdatePanel'
import { builtIn, channelFor, updateFor } from './updates'
import { runtime, entryLabel } from './runtime'
import { asFailure, descriptionFor, errorText, useText } from './i18n'
import { startPreferences } from './preferences'
import { LocalizedError } from './messages'
import './style.css'
import { Appearance } from './Appearance'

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
  const t = useText()
  const origin = { Local: t('手动添加', 'Manual'), Scoop: 'Scoop', BuildBay: 'Build Bay' }
  const [lib, setLib] = useState<Library>()
  const [fatal, setFatal] = useState<string | Error>('')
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
  const [message, setMessage] = useState<string | Error | [string, string]>('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [problem, setProblem] = useState<string | Error>('')
  const searchBox = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const timer = useRef<number>(0)
  const writing = useRef(false)
  const [busy, setBusy] = useState(false)
  const selfUpdate = useSelfUpdate(
    !!lib,
    () => busy || writing.current || !!progress,
    () =>
      notify(['Build Bay 更新失败，已恢复旧版', 'Build Bay update failed. Restored the previous version.']),
  )

  function checkAll() {
    updates.checkAll()
    void selfUpdate.check()
  }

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
      .catch((e) => setFatal(asFailure(e)))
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

  function notify(text: string | Error | [string, string]) {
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
            {errorText(fatal)}
            <button className="secondary" onClick={() => location.reload()}>
              {t('重试', 'Retry')}
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" /> {t('正在读取本地软件库', 'Loading your library')}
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
  const updateCount = badges.length + (selfUpdate.release ? 1 : 0)
  const available = presets().filter((a) => !library.apps.some((b) => same(a.id, b.id)))
  const matches = library.apps.filter((a) => a.name.toLowerCase().includes(search.trim().toLowerCase()))
  async function persist(next: Library) {
    if (writing.current)
      throw new LocalizedError('正在保存，请稍后再试', 'Saving changes. Try again in a moment.')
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
    persist(next).catch((e) => (popup ? setProblem(asFailure(e)) : notify(asFailure(e))))
  }
  function select(version: string) {
    if (app) change(update(library, { ...app, selected: version }))
  }
  async function activate(b: LocalBuild, folder = false) {
    if (!app || busy) return
    setBusy(true)
    try {
      await host.activate(app.id, b.version, folder)
      if (!folder) notify(['已启动 ' + app.name + ' ' + b.version, 'Launched ' + app.name + ' ' + b.version])
    } catch (e) {
      notify(asFailure(e))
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
      notify(
        count
          ? [
              '发现 ' + count + ' 个新版本',
              'Found ' + count + (count === 1 ? ' new version' : ' new versions'),
            ]
          : ['已扫描 Scoop，未发现新版本', 'Scoop scan complete. No new versions found.'],
      )
    } catch (e) {
      notify(asFailure(e))
    } finally {
      setBusy(false)
    }
  }
  async function importFile(file: File) {
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new LocalizedError('配置不能超过 2 MiB', 'Profiles cannot exceed 2 MiB.')
      const p = parseProfile(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      add(library, p)
      setPending(p)
      open('import')
    } catch (e) {
      notify(t('导入失败 · ', 'Import failed · ') + errorText(e))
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
        notify(['已通过 Scoop 登记 ' + release.version, 'Added ' + release.version + ' via Scoop'])
        return
      }
      if (release.kind === 'file') {
        const path = await host.download(release)
        if (path) {
          close()
          notify([
            '已校验并保存到 ' + path + '。完成安装后请添加本地版本。',
            'Verified and saved to ' + path + '. Install it, then add it as a local version.',
          ])
        }
        return
      }
      const build = await host.install(app.id, release)
      await commit(setBuild(app, build))
      setOnline(false)
      notify(['安装完成，已选择 ' + build.version, 'Installed and selected ' + build.version])
    } catch (e) {
      setProblem(asFailure(e))
    } finally {
      off?.()
      setProgress(null)
    }
  }
  const softwareButton = (
    <button className="add-app" onClick={() => open('addApp')}>
      <Plus /> {t('添加软件', 'Add software')}
    </button>
  )
  const addBuild = (
    <button className="secondary" onClick={() => open('addBuild')}>
      <Plus /> {t('添加版本', 'Add version')}
    </button>
  )
  return (
    <div className="shell">
      <SelfUpdatePanel update={selfUpdate} place="banner" />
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
            placeholder={t('搜索软件', 'Search apps')}
            aria-label={t('搜索软件', 'Search apps')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {!search && <kbd>Ctrl K</kbd>}
        </div>
        <div className="caption">
          <Layers3 /> {t('软件库', 'Library')} <span>{library.apps.length}</span>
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
                  title={t('发现新版 ', 'New version ') + updateFor(item, updates.get(item)!.items)!.newest}
                >
                  {t('有新版', 'Update')}
                </span>
              ) : (
                <span className="count">{item.versions.length}</span>
              )}
            </button>
          ))}
          {search && !matches.length && <p className="hint">{t('没有匹配的软件', 'No matching apps')}</p>}
          {softwareButton}
        </nav>
        <div className="tools">
          <button
            onClick={() => {
              open('updates')
              checkAll()
            }}
          >
            <BellRing /> {t('检查更新', 'Check for updates')}
            {updateCount > 0 && <span className="badge">{updateCount}</span>}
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
            <FileInput /> {t('导入配置', 'Import profile')}
          </button>
          <button onClick={() => open('prefs')}>
            <Settings /> {t('设置', 'Settings')} <small>v{appVersion}</small>
          </button>
        </div>
      </aside>
      {!app ? (
        <Empty title={t('软件库是空的', 'Your library is empty')}>{softwareButton}</Empty>
      ) : (
        <main key={app.id}>
          <section className={'hero ' + (app.cover ?? 'explorer')}>
            <div className="hero-img"></div>
            <button className="settings" onClick={() => open('manage')}>
              <SlidersHorizontal /> {t('软件设置', 'App settings')}
            </button>
            <div className="identity">
              <h1 className="cut" title={app.name}>
                {app.name}
              </h1>
              {app.description && (
                <p className="cut" title={descriptionFor(app)}>
                  {descriptionFor(app)}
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
                      <Play fill="currentColor" /> {t('启动', 'Launch')}
                    </button>
                    <button
                      className="switch"
                      aria-label={t('切换版本', 'Switch version')}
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
                    title={t('打开当前版本文件夹', 'Open current version folder')}
                    aria-label={t('打开当前版本文件夹', 'Open current version folder')}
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
                      <ArrowDownToLine /> {t('获取版本', 'Get versions')}
                    </>
                  ) : (
                    <>
                      <Plus /> {t('添加本地版本', 'Add local version')}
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
                {t('本地版本', 'Local versions')} <span>{app.versions.length}</span>
              </button>
              <button className={online ? 'on' : ''} onClick={() => setOnline(true)}>
                {t('在线版本', 'Online versions')}
              </button>
              <div className="actions">
                {!online && runtime.os === 'windows' && app.scan && (
                  <button
                    className="plain"
                    title={t('扫描本机 Scoop 软件目录', 'Scan the local Scoop apps folder')}
                    disabled={busy}
                    onClick={rescan}
                  >
                    <RefreshCw /> {t('重新扫描', 'Rescan')}
                  </button>
                )}
                {online ? (
                  <button className="secondary" onClick={() => open('source')}>
                    <CodeXml /> {t('版本源', 'Source')}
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
                  <span>{t('版本', 'Version')}</span>
                  <span>{t('来源', 'Source')}</span>
                  <span>{t('启动路径', 'Executable path')}</span>
                  <span>{t('操作', 'Actions')}</span>
                </div>
                <div className="rows" onScroll={() => setMenu('')}>
                  {app.versions.map((b) => (
                    <div className={'grid row ' + (b === selected ? 'current' : '')} key={b.version}>
                      <button
                        className="version"
                        onClick={() => select(b.version)}
                        aria-pressed={b === selected}
                        title={t('选择 ', 'Select ') + b.version}
                      >
                        <span className="radio"></span>
                        <span className="cut">{b.version}</span>
                        {b === selected && <em>{t('当前', 'Current')}</em>}
                      </button>
                      <span className="provider">{origin[b.origin]}</span>
                      <button className="filepath" title={b.path} onClick={() => activate(b, true)}>
                        <span className="cut">{b.path}</span>
                      </button>
                      <div className="ops">
                        <button
                          className="icon"
                          aria-label={t('打开文件夹 ', 'Open folder for ') + b.version}
                          title={t('打开文件夹', 'Open folder')}
                          onClick={() => activate(b, true)}
                        >
                          <FolderOpen />
                        </button>
                        <button
                          className="icon"
                          data-menu
                          aria-label={t('更多操作 ', 'More actions for ') + b.version}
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
              <Empty title={t('尚未添加本地版本', 'No local versions yet')}>
                <button className="plain" onClick={() => open('addBuild')}>
                  {t(
                    '选择本机' + entryLabel[runtime.os] + '文件',
                    'Choose a local ' + entryLabel[runtime.os],
                  )}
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
            {t('启动此版本', 'Launch this version')}
          </button>
          <button onClick={() => open('edit')}>{t('编辑版本', 'Edit version')}</button>
          <button className="warn" onClick={() => open('detach')}>
            {t('解除关联', 'Unlink version')}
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
          checkAll={checkAll}
          selfUpdate={selfUpdate}
          close={close}
          view={async (item) => {
            try {
              await persist({ ...library, active: item.id })
              setOnline(true)
            } catch (e) {
              notify(asFailure(e))
            }
          }}
        />
      )}
      {popup === 'prefs' && (
        <Modal title={t('设置', 'Settings')} close={close}>
          <Appearance />
          <SelfUpdatePanel update={selfUpdate} place="settings" />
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
                  setProblem(asFailure(e))
                } finally {
                  writing.current = false
                }
              }}
            />
            {t('自动检查已安装软件更新', 'Check installed apps automatically')}
          </label>
          <p className="hint">
            {t(
              '启动及每 6 小时检查，仅提示新版。自定义源需在软件设置中开启。',
              'Check on startup and every 6 hours. Updates require confirmation. Enable custom sources separately in App settings.',
            )}
          </p>
          <label>
            {t('软件库目录', 'Library folder')}
            <code>{root}</code>
          </label>
          <p className="hint">
            {t(
              '软件记录保存在 library.json，仅托管版本保存在 packages。',
              'library.json stores your app list. Only managed builds go in packages.',
            )}
          </p>
          {available.length > 0 && <label>{t('恢复内置软件', 'Restore built-in apps')}</label>}
          {available.map((a) => (
            <button
              key={a.id}
              className="secondary"
              onClick={() =>
                host
                  .scan(a)
                  .then((p) => change(add(library, p)))
                  .catch((e) => setProblem(asFailure(e)))
              }
            >
              <Plus /> {a.name}
            </button>
          ))}
          {problem && <p role="alert">{errorText(problem)}</p>}
          <footer>
            <button className="primary" onClick={close}>
              {t('完成', 'Done')}
            </button>
          </footer>
        </Modal>
      )}
      {popup === 'import' && pending && (
        <Modal title={t('导入软件配置', 'Import app profile')} close={close}>
          <h3>{pending.name}</h3>
          <div className="hint">
            {pending.versions.length}
            {t(' 个本地版本', pending.versions.length === 1 ? ' local version' : ' local versions')}
            {pending.source?.script && t(' · 包含自定义脚本', ' · Includes a custom script')}
          </div>
          {pending.source && <code>{pending.source.url ?? t('内嵌 JSON', 'Inline JSON')}</code>}
          <p>
            {t(
              '仅导入可信配置。导入时不会联网或运行程序。打开在线版本时将读取版本源并运行配置的转换脚本。',
              'Import only trusted profiles. Importing works offline and runs no programs. Opening Online versions reads the source and runs its conversion script.',
            )}
          </p>
          {problem && <p role="alert">{errorText(problem)}</p>}
          <Actions close={close}>
            <button className="primary" onClick={() => change(add(library, pending))}>
              {t('确认导入', 'Import')}
            </button>
          </Actions>
        </Modal>
      )}
      {(popup === 'remove' || popup === 'detach') && app && (
        <Modal
          title={popup === 'remove' ? t('移除软件', 'Remove app') : t('解除版本关联', 'Unlink version')}
          close={close}
        >
          <p>
            {popup === 'detach'
              ? t(
                  `确认解除 ${app.name} ${target?.version} 的关联？`,
                  `Unlink ${app.name} ${target?.version} from your library? `,
                )
              : t(
                  `确认从软件库移除 ${app.name} 及全部版本记录？`,
                  `Remove ${app.name} and all its versions from your library? `,
                )}
            {t('磁盘中的文件将保留。', 'Files on disk will be kept.')}
          </p>
          {problem && <p role="alert">{errorText(problem)}</p>}
          <Actions close={close}>
            <button
              className="danger"
              onClick={() => {
                if (popup === 'detach' && target) return change(update(library, detach(app, target.version)))
                const apps = library.apps.filter((a) => a !== app)
                change({ ...library, apps, active: apps[0]?.id ?? '' })
              }}
            >
              {t('确认移除', 'Remove')}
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
      <SelfUpdateProgress update={selfUpdate} />
      {message && (
        <div role="status" className="toast">
          {Array.isArray(message) ? t(...message) : errorText(message)}
        </div>
      )}
    </div>
  )
}

startPreferences()
createRoot(document.getElementById('root')!).render(<App />)
