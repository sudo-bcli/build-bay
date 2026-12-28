import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getPreferences,
  readPreferences,
  resolveLanguage,
  resolveTheme,
  setPreferences,
  startPreferences,
} from '../src/preferences'
import { descriptionFor, errorText } from '../src/i18n'
import { LocalizedError } from '../src/messages'
import { presets } from '../src/model'

const native = vi.hoisted(() => ({ locale: vi.fn(), theme: vi.fn(async () => {}) }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: native.locale, isTauri: () => true }))
vi.mock('@tauri-apps/api/app', () => ({ setTheme: native.theme }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('system defaults and manual preferences', () => {
  it('handles Chinese locale variants and falls back to English for other languages', () => {
    for (const tag of ['zh', 'zh-CN', 'ZH-Hant-TW', 'zh_HK.UTF-8']) {
      expect(resolveLanguage('system', tag)).toBe('zh-CN')
    }
    for (const tag of ['en-GB', 'fr-FR', 'ja', '']) expect(resolveLanguage('system', tag)).toBe('en')
    expect(resolveLanguage('en', 'zh-CN')).toBe('en')
    expect(resolveLanguage('zh-CN', 'en-US')).toBe('zh-CN')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
  })

  it('ignores corrupt data without losing an independently valid setting', () => {
    for (const input of ['{', '{}', '[]', 'null', null]) {
      expect(readPreferences(input)).toEqual({ language: 'system', theme: 'system', selfUpdates: true })
    }
    expect(readPreferences('{"language":"de","theme":"dark"}')).toEqual({
      language: 'system',
      theme: 'dark',
      selfUpdates: true,
    })
    expect(readPreferences('{"language":"en","theme":false}')).toEqual({
      language: 'en',
      theme: 'system',
      selfUpdates: true,
    })
  })

  it('follows system events only while automatic, restores both choices, and preserves custom content', async () => {
    const media = Object.assign(new EventTarget(), { matches: false })
    const win = Object.assign(new EventTarget(), { matchMedia: () => media })
    const root = { lang: '', dataset: { theme: '' } }
    let saved: string | null = null
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', { documentElement: root })
    vi.stubGlobal('navigator', { language: 'zh-CN' })
    vi.stubGlobal('localStorage', {
      getItem: () => saved,
      setItem: (_key: string, value: string) => {
        saved = value
      },
    })
    native.locale.mockResolvedValue('en-US')
    const profile = presets()[0]
    const error = new LocalizedError('检查失败', 'Check failed')
    let stop = startPreferences()
    try {
      await vi.waitFor(() => expect(root.lang).toBe('en'))
      expect(descriptionFor(profile)).toContain('3D modeling')
      expect(descriptionFor({ ...profile, description: '自己的介绍' })).toBe('自己的介绍')
      expect(errorText(error)).toBe('Check failed')
      expect(root.dataset.theme).toBe('light')
      media.matches = true
      media.dispatchEvent(new Event('change'))
      expect(root.dataset.theme).toBe('dark')
      setPreferences({ selfUpdates: false })
      expect(getPreferences().selfUpdates).toBe(false)
      setPreferences({ language: 'zh-CN' })
      setPreferences({ theme: 'light' })
      expect(native.theme).toHaveBeenCalledWith('light')
      expect(errorText(error)).toBe('检查失败')
      expect(descriptionFor(profile)).toBe(profile.description)
      stop()
      stop = startPreferences()
      win.dispatchEvent(new Event('languagechange'))
      media.dispatchEvent(new Event('change'))
      expect(getPreferences()).toMatchObject({ locale: 'zh-CN', appearance: 'light' })
      expect(readPreferences(saved)).toEqual({ language: 'zh-CN', theme: 'light', selfUpdates: false })
      expect(getPreferences().selfUpdates).toBe(false)
      setPreferences({ language: 'system', theme: 'system' })
      expect(native.theme).toHaveBeenLastCalledWith(null)
      await vi.waitFor(() => expect(root.lang).toBe('en'))
      expect(root.dataset.theme).toBe('dark')
      native.locale.mockResolvedValue('zh-HK')
      win.dispatchEvent(new Event('languagechange'))
      await vi.waitFor(() => expect(root.lang).toBe('zh-CN'))
      vi.stubGlobal('localStorage', {
        setItem: () => {
          throw new Error('read only')
        },
      })
      setPreferences({ language: 'en' })
      expect(getPreferences()).toMatchObject({ locale: 'en', unsaved: true })
    } finally {
      stop()
    }
  })
})
