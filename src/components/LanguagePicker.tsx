import { languages, setLanguage, t, useLanguage } from '../i18n'
import type { Language } from '../i18n'

function LanguagePicker() {
  const language = useLanguage()

  return (
    <select
      className="language-picker"
      value={language}
      onChange={(event) => setLanguage(event.target.value as Language)}
      aria-label={t('Language')}
    >
      {languages.map((item) => (
        <option value={item.value} lang={item.value} key={item.value}>{item.label}</option>
      ))}
    </select>
  )
}

export default LanguagePicker
