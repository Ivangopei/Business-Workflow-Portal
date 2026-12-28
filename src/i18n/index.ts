import { useSyncExternalStore } from 'react'
import de from './de'
import ru from './ru'
import uk from './uk'

export type Language = 'en' | 'ru' | 'uk' | 'de'

// the english text is the key. a text that's missing in a language stops the build.
export type Text = keyof typeof ru
export type Translation = Record<Text, string | Forms>

// texts with a number in them, e.g. "1 document" and "2 documents"
export type Forms = { one: string; few?: string; many?: string; other: string }

export const languages: { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'Русский' },
  { value: 'uk', label: 'Українська' },
  { value: 'de', label: 'Deutsch' },
]

// the one place where english isn't just the key itself
const en: Partial<Translation> = {
  '{count} documents': { one: '{count} document', other: '{count} documents' },
  'Waiting {count} days': { one: 'Waiting {count} day', other: 'Waiting {count} days' },
}

const translations: Record<Language, Partial<Translation>> = { en, ru, uk, de }
const locales: Record<Language, string> = { en: 'en-US', ru: 'ru-RU', uk: 'uk-UA', de: 'de-DE' }

// the choice is kept in this browser, so it also works on the sign-in page
const STORAGE_KEY = 'atlas-language'
const listeners = new Set<() => void>()
let language = savedLanguage()
document.documentElement.lang = language

function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return languages.find((item) => item.value === saved)?.value ?? 'en'
  } catch {
    return 'en' // some browsers block storage
  }
}

export function setLanguage(value: Language) {
  language = value
  document.documentElement.lang = value
  try {
    localStorage.setItem(STORAGE_KEY, value)
  } catch {
    // still works until the page is closed
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// App uses this, so every page is drawn again when the language changes
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, () => language)
}

// for dates and times
export function locale(): string {
  return locales[language]
}

type Values = Record<string, string | number>

// t('Delete {name}?', { name: 'Form' }) -> "Delete Form?" in the chosen language
export function t(text: Text, values: Values = {}): string {
  let found = translations[language][text] ?? text
  if (typeof found !== 'string') {
    const form = new Intl.PluralRules(language).select(Number(values.count))
    found = found[form as keyof Forms] ?? found.other
  }
  return found.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole))
}

// english sentences from the api that have a name or a word in the middle
const patterns: Text[] = [
  "This doesn't look like a real {kind} file, so it wasn't saved.",
  'Marked as waiting on {name}:',
]

// translates a text the api sent in english. texts atlas doesn't know stay as they are.
export function fromApi(text: string): string {
  if (Object.hasOwn(ru, text)) return t(text as Text)
  for (const pattern of patterns) {
    const [start, name, end] = pattern.split(/\{(\w+)\}/)
    if (text.length > start.length + end.length && text.startsWith(start) && text.endsWith(end)) {
      return t(pattern, { [name]: text.slice(start.length, text.length - end.length) })
    }
  }
  return text
}
