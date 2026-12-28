import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { usePreferences } from './i18n'

interface SelfRelease {
  current: string
  version: string
  size: number
  portable: boolean
}
interface SelfProgress {
  received: number
  total: number
}

export function scheduleChecks(check: () => void) {
  check()
  const timer = window.setInterval(check, 6 * 60 * 60 * 1000)
  return () => window.clearInterval(timer)
}

// Only the version goes back to the host. URLs, filenames and signatures never come from the UI.
export async function installSelfUpdate(version: string, onProgress: (p: SelfProgress) => void) {
  const off = await listen<SelfProgress>('self-update-progress', (e) => onProgress(e.payload))
  try {
    await invoke('install_self_update', { version })
  } finally {
    off()
  }
}

export function useSelfUpdate(ready: boolean, blocked: () => boolean, onRollback: () => void) {
  const { selfUpdates } = usePreferences()
  const native = isTauri()
  const [release, setRelease] = useState<SelfRelease | null>()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const [deferred, setDeferred] = useState(false)
  const [progress, setProgress] = useState<SelfProgress>()
  const active = useRef(false)
  const reportRollback = useEffectEvent(onRollback)

  // The worker must see a healthy, rendered app before it discards the previous copy.
  useEffect(() => {
    if (!native || !ready) return
    invoke<boolean>('confirm_self_update')
      .then((restored) => {
        if (restored) reportRollback()
      })
      .catch(() => {})
  }, [native, ready])

  const check = useCallback(async () => {
    if (!native || active.current) return
    active.current = true
    setChecking(true)
    setError('')
    try {
      setRelease(await invoke<SelfRelease | null>('check_self_update'))
      setDeferred(false)
    } catch (err) {
      setRelease(undefined)
      setError(String(err) || 'failed')
    } finally {
      setChecking(false)
      active.current = false
    }
  }, [native])

  useEffect(() => {
    if (native && ready && selfUpdates) return scheduleChecks(check)
  }, [native, ready, selfUpdates, check])

  async function install() {
    if (!native || active.current || !release?.portable) return
    if (blocked()) {
      setError('busy')
      return
    }
    active.current = true
    setError('')
    setProgress({ received: 0, total: release.size })
    try {
      await installSelfUpdate(release.version, setProgress)
      // Keep the modal locked while the host hands off to the update worker and exits.
    } catch (err) {
      setError(String(err) || 'failed')
      setProgress(undefined)
      active.current = false
    }
  }
  const notes = () => invoke('open_self_release').catch(() => setError('open'))
  return {
    native,
    release,
    checking,
    error,
    progress,
    deferred,
    check,
    install,
    notes,
    later: () => setDeferred(true),
  }
}

export type SelfUpdate = ReturnType<typeof useSelfUpdate>
