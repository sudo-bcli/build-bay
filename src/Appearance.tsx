import { Languages, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { setPreferences, type Preferences } from './preferences'
import { usePreferences, useText } from './i18n'
import './preferences.css'

export function Appearance() {
  const t = useText()
  const { language, theme, locale, unsaved } = usePreferences()
  const themes = [
    { value: 'system', Icon: Monitor, label: t('跟随系统', 'System') },
    { value: 'light', Icon: Sun, label: t('浅色', 'Light') },
    { value: 'dark', Icon: Moon, label: t('深色', 'Dark') },
  ] as const

  return (
    <div className="preferences">
      <label className="language-choice">
        <span>
          <Languages aria-hidden />
          {t('界面语言', 'Language')}
        </span>
        <select
          value={language}
          onChange={(event) => setPreferences({ language: event.target.value as Preferences['language'] })}
        >
          <option value="system">
            {t('跟随系统', 'System')}
            {language === 'system' && (locale === 'en' ? ' · English' : ' · 简体中文')}
          </option>
          <option value="zh-CN" lang="zh-CN">
            简体中文
          </option>
          <option value="en" lang="en">
            English
          </option>
        </select>
      </label>
      <fieldset>
        <legend>
          <Palette aria-hidden />
          {t('外观', 'Appearance')}
        </legend>
        <div className="themes">
          {themes.map(({ value, Icon, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="theme"
                value={value}
                checked={theme === value}
                onChange={() => setPreferences({ theme: value })}
              />
              <span>
                <Icon aria-hidden />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {unsaved && (
        <p role="alert">
          {t(
            '无法保存偏好设置，本次更改仅在当前窗口生效。',
            'Could not save preferences. These changes apply only to this window.',
          )}
        </p>
      )}
    </div>
  )
}
