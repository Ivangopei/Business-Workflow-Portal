import type { Text } from '../i18n'
import type { Program } from './projects'

export type SourceGroup = 'official' | 'legal' | 'farm'
export type NewsTopic = 'wages' | 'caps' | 'filing' | 'enforcement' | 'housing' | 'law'

export type Article = {
  id: number
  source: string
  url: string
  title: string
  summary: string | null
  type: string | null
  publisher: string | null
  published_on: string
  programs: Program[]
  topics: NewsTopic[]
  is_read: boolean
  is_saved: boolean
  is_hidden: boolean
}

export type Source = {
  key: string
  name: string
  group: SourceGroup
  url: string
  checked_at: string | null // null = never checked
  worked: boolean
}

// GET /api/news
export type NewsData = { articles: Article[]; sources: Source[] }

export const sourceGroups: { value: SourceGroup; label: Text }[] = [
  { value: 'official', label: 'Government' },
  { value: 'legal', label: 'Immigration lawyers' },
  { value: 'farm', label: 'Farming' },
]

export const topicLabels: Record<NewsTopic, Text> = {
  wages: 'Wages',
  caps: 'Visa limits and cutoff dates',
  filing: 'Forms, fees and filing',
  enforcement: 'Inspections and penalties',
  housing: 'Housing and transportation',
  law: 'Laws and court cases',
}

// what stays picked the next time the page opens
export type Filters = {
  program: Program | 'all'
  topic: NewsTopic | ''
  days: number // 0 = any time
  oldestFirst: boolean
  skippedSources: string[] // the unticked ones, so a new source starts ticked
  perPage: number
}

export const noFilters: Filters = { program: 'all', topic: '', days: 0, oldestFirst: false, skippedSources: [], perPage: 25 }

export const pageSizes = [10, 25, 50, 100]

const STORAGE_KEY = 'atlas-news-filters'

export function savedFilters(): Filters {
  try {
    const filters: Filters = { ...noFilters, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') }
    return pageSizes.includes(filters.perPage) ? filters : { ...filters, perPage: noFilters.perPage }
  } catch {
    return noFilters // some browsers block storage
  }
}

export function saveFilters(filters: Filters) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters))
  } catch {
    // still works until the page is closed
  }
}
