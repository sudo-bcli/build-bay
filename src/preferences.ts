import { invoke, isTauri } from '@tauri-apps/api/core'
import { setTheme } from '@tauri-apps/api/app'

export type Language = 'zh-CN' | 'en'
export type Theme = 'light' | 'dark'
export interface Preferences {
  language: 'system' | Language
  theme: 'system' | Theme
  selfUpdates: boolean
}

const key = 'build-bay.preferences.v1'

// UI settings stay on this device, independent of library imports and exports.
export function readPreferences(value: string | null): Preferences {
  let data: Partial<Preferences> | null = null
  try {
    data = JSON.parse(value ?? 'null')
  } catch {
    // Malformed preferences must never block access to the library.
  }
  const { language, theme, selfUpdates } = data ?? {}
  return {
    language: language === 'zh-CN' || language === 'en' ? language : 'system',
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    selfUpdates: selfUpdates !== false,
  }
}

export function resolveLanguage(choice: Preferences['language'], locale: string): Language {
  if (choice !== 'system') return choice
  return /^zh(?:$|[-_.@])/i.test(locale.trim()) ? 'zh-CN' : 'en'
}

export function resolveTheme(choice: Preferences['theme'], dark: boolean): Theme {
  return choice === 'system' ? (dark ? 'dark' : 'light') : choice
}

let choices = readPreferences(null)
let systemLocale = ''
let media: MediaQueryList | undefined
let snapshot = { ...choices, locale: 'zh-CN' as Language, appearance: 'dark' as Theme, unsaved: false }
const listeners = new Set<() => void>()
export const getPreferences = () => snapshot
export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function apply(unsaved = snapshot.unsaved) {
  const locale = resolveLanguage(
    choices.language,
    systemLocale || navigator.languages?.[0] || navigator.language,
  )
  const appearance = resolveTheme(choices.theme, media?.matches ?? false)
  const root = document.documentElement
  if (
    root.dataset.theme &&
    snapshot.locale === locale &&
    snapshot.appearance === appearance &&
    snapshot.language === choices.language &&
    snapshot.theme === choices.theme &&
    snapshot.selfUpdates === choices.selfUpdates &&
    snapshot.unsaved === unsaved
  )
    return
  root.lang = locale
  root.dataset.theme = appearance
  const updateNative = snapshot.theme !== choices.theme
  snapshot = { ...choices, locale, appearance, unsaved }
  if (updateNative && isTauri()) {
    // The web content also works on desktops without native window theming.
    void setTheme(choices.theme === 'system' ? null : choices.theme).catch(() => {})
  }
  for (const listener of listeners) listener()
}

export function setPreferences(change: Partial<Preferences>) {
  choices = { ...choices, ...change }
  let unsaved = false
  try {
    localStorage.setItem(key, JSON.stringify(choices))
  } catch {
    unsaved = true
  }
  apply(unsaved)
  if (change.language === 'system') void refreshLanguage()
}

let request = 0
async function refreshLanguage() {
  if (choices.language !== 'system') return
  const current = ++request
  // A WebView may use a different UI language from its host operating system.
  const locale = isTauri() ? await invoke<string | null>('system_language').catch(() => null) : null
  if (current !== request) return
  systemLocale = locale ?? ''
  apply()
}

export function startPreferences() {
  try {
    choices = readPreferences(localStorage.getItem(key))
  } catch {
    choices = readPreferences(null)
  }
  media = window.matchMedia('(prefers-color-scheme: dark)')
  apply()
  void refreshLanguage()
  const changed = () => apply()
  media.addEventListener('change', changed)
  window.addEventListener('languagechange', refreshLanguage)
  window.addEventListener('focus', refreshLanguage)
  return () => {
    request++
    media?.removeEventListener('change', changed)
    window.removeEventListener('languagechange', refreshLanguage)
    window.removeEventListener('focus', refreshLanguage)
  }
}
