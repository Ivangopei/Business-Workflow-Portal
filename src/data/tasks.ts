export type TaskStatus = 'todo' | 'in-progress' | 'waiting' | 'done'
export type TaskPriority = 'high' | 'medium' | 'low'

// One row from GET /api/tasks (used by the Tasks page)
export type Task = {
  id: number
  title: string
  client_id: number
  project_id: number | null
  waiting_on_contact_id: number | null
  client: string
  project: string | null
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null // "2026-10-19"
  overdue: boolean | null
  waiting_on: string | null
  waiting_days: number | null // since it started waiting
}

// What POST /api/tasks expects
export type NewTask = {
  client_id: number
  project_id: number | null
  title: string
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null
  waiting_on_contact_id: number | null
}
