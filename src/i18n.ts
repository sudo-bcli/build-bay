import { useSyncExternalStore } from 'react'
import catalog from './catalog.json'
import type { Profile } from './types'
import { getPreferences, subscribe } from './preferences'
import { nativeMessage } from './nativeMessages'
import { LocalizedError } from './messages'

export const usePreferences = () => useSyncExternalStore(subscribe, getPreferences)
export const isEnglish = () => getPreferences().locale === 'en'

const chinese = (zh: string, _en: string) => zh
const english = (_zh: string, en: string) => en
export function useText() {
  return usePreferences().locale === 'en' ? english : chinese
}

const descriptions = new Map([
  ['blender', '3D modeling, animation and rendering'],
  ['krita', 'Digital painting and illustration'],
  ['godot', '2D and 3D game engine'],
])

export function descriptionFor(app: Profile): string {
  const original = catalog.find((item) => item.id === app.id)
  if (isEnglish() && original && app.description === original.description) {
    return descriptions.get(app.id) ?? original.description
  }
  return app.description ?? ''
}

// Keep untranslated failures in state so switching languages also updates cached errors.
export function asFailure(raw: unknown) {
  return raw instanceof Error ? raw : String(raw)
}

export function errorText(raw: unknown): string {
  if (raw instanceof LocalizedError) return isEnglish() ? raw.english : raw.message
  if (raw instanceof SyntaxError)
    return isEnglish() ? 'Invalid JSON. Check the syntax.' : 'JSON 格式无效，请检查语法。'
  const message = raw instanceof Error ? raw.message : String(raw)
  return isEnglish() ? nativeMessage(message) : message
}
