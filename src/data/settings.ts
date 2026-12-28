import type { FollowUpMethod } from './followUps'
import type { TaskPriority } from './tasks'

// GET /api/settings
export type Settings = {
  company_name: string
  timezone: string | null
  hours_start: string // "09:00"
  hours_end: string
  default_priority: TaskPriority
  default_method: FollowUpMethod
  waiting_days: number
  uploads_on: boolean // false until the server has a bucket for files
  today: string // the date in the business's time zone
}
