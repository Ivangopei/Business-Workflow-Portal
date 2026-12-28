import { locale } from './i18n'

// "2026-10-25" -> a Date at local midnight.
// new Date("2026-10-25") would be read as UTC and can land on the previous day.
export function parseDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

// "2026-10-25" -> "Oct 25", with the year when it isn't this year
export function formatDate(value: string): string {
  const date = parseDate(value)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(locale(), {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
}

// a Date -> "2026-10-25" in local time, the format date inputs use
export function toDateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// a Date -> "14:30" in local time, the format time inputs use
export function toTimeInput(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
}
