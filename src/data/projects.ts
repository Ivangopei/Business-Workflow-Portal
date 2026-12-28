import type { Text } from '../i18n'
import type { TaskPriority, TaskStatus } from './tasks'

export type ProjectStatus = 'active' | 'on-hold' | 'completed'
export type Program = 'h2a' | 'h2b' | 'eb3'

// one row from GET /api/projects
export type Project = {
  id: number
  name: string
  client_id: number
  client: string
  program: Program
  status: ProjectStatus
  total_tasks: number
  completed: number
  waiting: number
  progress: number
}

export type ProjectTask = {
  id: number
  title: string
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null
  waiting_on: string | null
  overdue: boolean
}

// GET /api/projects/3
export type ProjectWithTasks = Project & { tasks: ProjectTask[] }

// Shared by the Projects page and the project detail page.
export const programLabels: Record<Program, string> = {
  h2a: 'H-2A',
  h2b: 'H-2B',
  eb3: 'EB-3',
}

export const projectStatusLabels: Record<ProjectStatus, Text> = {
  active: 'Active',
  'on-hold': 'On hold',
  completed: 'Completed',
}
