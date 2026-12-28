import { useCallback, useEffect, useRef, useState } from 'react'
import type { Library, Profile, Release } from './types'
import { candidates } from './host'
import { asFailure } from './i18n'
import { channelFor, mayCheck } from './updates'

export interface Result {
  fetching: boolean
  items: Release[]
  checked?: number
  error?: string | Error
}

function key(app: Profile) {
  const channel = channelFor(app)
  return app.id + ':' + channel + (channel === 'custom' ? ':' + JSON.stringify(app.source) : '')
}

// Keep the last successful list visible on a transient failure. The response
// for a previous channel or previous custom script cannot replace the active one.
export function useUpdates(lib: Library | undefined, online: boolean) {
  const [checks, setChecks] = useState(new Map<string, Result>())
  const inflight = useRef(new Map<string, Promise<void>>())
  const active = lib?.apps.find((a) => a.id === lib.active)
  const automatic = lib?.autoCheck !== false
  const get = (app: Profile) => checks.get(key(app))
  const check = useCallback((app: Profile) => {
    const k = key(app)
    const existing = inflight.current.get(k)
    if (existing) return existing
    setChecks((prev) => new Map(prev).set(k, { items: [], ...prev.get(k), fetching: true, error: undefined }))
    const task = candidates(app)
      .then((items) => {
        setChecks((prev) => new Map(prev).set(k, { items, fetching: false, checked: Date.now() }))
      })
      .catch((err) => {
        setChecks((prev) =>
          new Map(prev).set(k, { items: [], ...prev.get(k), fetching: false, error: asFailure(err) }),
        )
      })
      .finally(() => inflight.current.delete(k))
    inflight.current.set(k, task)
    return task
  }, [])

  const checkedOnce = useRef(new Set<string>())
  useEffect(() => {
    if (!lib) return
    // On subsequent edits re-check only a newly activated or newly enabled source.
    const allowed = lib.apps.filter(mayCheck)
    const next = new Set<string>()
    if (automatic)
      for (const a of allowed) {
        const k = key(a)
        next.add(k)
        if (!checkedOnce.current.has(k)) void check(a)
      }
    checkedOnce.current = next
    if (online && active && !checks.has(key(active))) void check(active)
    setChecks((prev) => {
      const known = new Set(lib.apps.map(key))
      return [...prev.keys()].every((k) => known.has(k))
        ? prev
        : new Map([...prev].filter(([k]) => known.has(k)))
    })
  }, [lib, online, check, active, automatic])

  const current = useRef(lib)
  current.current = lib
  const checkAll = useCallback(() => {
    for (const app of current.current?.apps ?? []) if (mayCheck(app)) void check(app)
  }, [check])
  useEffect(() => {
    if (!automatic) return
    const timer = window.setInterval(checkAll, 6 * 60 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [automatic, checkAll])
  return { get, check, checkAll }
}
