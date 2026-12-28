import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiFetch, errorMessage } from '../api'
import { formatDate } from '../dates'
import type { Settings } from '../data/settings'
import type { Task, NewTask, TaskStatus, TaskPriority } from '../data/tasks'
import { t } from '../i18n'
import type { Text } from '../i18n'

const statusLabels: Record<TaskStatus, Text> = {
  todo: 'To do',
  'in-progress': 'In progress',
  waiting: 'Waiting on',
  done: 'Done',
}

const priorityLabels: Record<TaskPriority, Text> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

async function fetchTasks(): Promise<Task[]> {
  const response = await apiFetch('/api/tasks')
  if (!response.ok) throw new Error(`Server error (${response.status})`)
  return response.json()
}

function formatDue(dueDate: string | null): string {
  if (!dueDate) return t('No due date')
  return formatDate(dueDate)
}

type ClientOption = { id: number; name: string }
type LinkedOption = { id: number; name: string; client_id: number }

type TaskModalProps = {
  task: Task | null // null = adding a new task, a task = editing that task
  defaultPriority: TaskPriority
  onClose: () => void
  onSave: (task: NewTask) => Promise<void>
}

// One popup for both "New task" and "Edit task".
// When editing, every field starts filled in with the task's current info.
function TaskModal({ task, defaultPriority, onClose, onSave }: TaskModalProps) {
  const isEditing = task !== null

  // Client, project, status and waiting-on are controlled (kept in state) because
  // they depend on each other: changing the client resets the project and contact.
  const [clientId, setClientId] = useState(task ? String(task.client_id) : '')
  const [projectId, setProjectId] = useState(task?.project_id ? String(task.project_id) : '')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo')
  const [contactId, setContactId] = useState(
    task?.waiting_on_contact_id ? String(task.waiting_on_contact_id) : '',
  )

  const [clients, setClients] = useState<ClientOption[]>([])
  const [projects, setProjects] = useState<LinkedOption[]>([])
  const [contacts, setContacts] = useState<LinkedOption[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load the dropdown options once, when the modal opens
  useEffect(() => {
    Promise.all([
      apiFetch('/api/clients').then((r) => r.json()),
      apiFetch('/api/projects').then((r) => r.json()),
      apiFetch('/api/contacts').then((r) => r.json()),
    ])
      .then(([c, p, ct]) => {
        setClients(c)
        setProjects(p)
        setContacts(ct)
      })
      .catch(() => setError(t('Could not load clients. Is the API running?')))
  }, [])

  // Only show projects and contacts that belong to the picked client
  const clientProjects = projects.filter((p) => p.client_id === Number(clientId))
  const clientContacts = contacts.filter((c) => c.client_id === Number(clientId))

  function changeClient(newClientId: string) {
    setClientId(newClientId)
    setProjectId('') // the old project/contact belong to the old client
    setContactId('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const dueValue = String(form.get('due') ?? '')

    const newTask: NewTask = {
      client_id: Number(clientId),
      project_id: projectId ? Number(projectId) : null,
      title: String(form.get('title')).trim(),
      status: status,
      priority: form.get('priority') as TaskPriority,
      due_date: dueValue || null, // the date input already gives "YYYY-MM-DD"
      waiting_on_contact_id: status === 'waiting' && contactId ? Number(contactId) : null,
    }

    setIsSaving(true)
    setError(null)
    try {
      await onSave(newTask)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save the task'))
      setIsSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="task-modal-title">
        <div className="modal-header">
          <h3 id="task-modal-title">{isEditing ? t('Edit task') : t('New task')}</h3>
          <button className="modal-close" onClick={onClose} aria-label={t('Close')}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-field">
              <label htmlFor="task-title">{t('Task')}</label>
              <input
                id="task-title"
                name="title"
                type="text"
                placeholder={t('e.g. Collect signed job offers')}
                required
                autoFocus
                defaultValue={task?.title}
              />
            </div>

            <div className="form-field">
              <label htmlFor="task-client">{t('Client')}</label>
              <select
                id="task-client"
                value={clientId}
                onChange={(event) => changeClient(event.target.value)}
                required
              >
                <option value="" disabled>{t('Pick a client')}</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="task-project">{t('Project (optional)')}</label>
              <select
                id="task-project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                disabled={!clientId}
              >
                <option value="">{t('None')}</option>
                {clientProjects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="task-priority">{t('Priority')}</label>
                <select id="task-priority" name="priority" defaultValue={task?.priority ?? defaultPriority}>
                  <option value="high">{t('High')}</option>
                  <option value="medium">{t('Medium')}</option>
                  <option value="low">{t('Low')}</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="task-due">{t('Due date')}</label>
                <input id="task-due" name="due" type="date" defaultValue={task?.due_date ?? ''} />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="task-status">{t('Status')}</label>
              <select
                id="task-status"
                value={status}
                onChange={(event) => setStatus(event.target.value as TaskStatus)}
              >
                <option value="todo">{t('To do')}</option>
                <option value="in-progress">{t('In progress')}</option>
                <option value="waiting">{t('Waiting on someone')}</option>
                <option value="done">{t('Done')}</option>
              </select>
            </div>

            {status === 'waiting' && (
              <div className="form-field">
                <label htmlFor="task-waiting-on">{t('Waiting on')}</label>
                <select
                  id="task-waiting-on"
                  value={contactId}
                  onChange={(event) => setContactId(event.target.value)}
                  required
                  disabled={!clientId}
                >
                  <option value="" disabled>
                    {clientId ? t('Pick a contact') : t('Pick a client first')}
                  </option>
                  {clientContacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>{t('Cancel')}</button>
            <button type="submit" disabled={isSaving}>
              {isSaving ? t('Saving...') : isEditing ? t('Save changes') : t('Add task')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

type StatusFilter = 'all' | TaskStatus

const statusTabs: { value: StatusFilter; label: Text }[] = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'waiting', label: 'Waiting on' },
  { value: 'done', label: 'Done' },
]

function Tasks({ settings }: { settings: Settings }) {
  const [params] = useSearchParams()
  const [tasks, setTasks] = useState<Task[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null) // null = adding
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [searchText, setSearchText] = useState(params.get('q') ?? '') // filled in when coming from the search page

  const search = searchText.trim().toLowerCase()

  // The tasks to show in the table: a task must pass every filter
  const visibleTasks = tasks.filter((task) => {
    const matchesStatus = statusFilter === 'all' || task.status === statusFilter
    const matchesSearch =
      search === '' ||
      task.title.toLowerCase().includes(search) ||
      task.client.toLowerCase().includes(search) ||
      (task.project ?? '').toLowerCase().includes(search) ||
      (task.waiting_on ?? '').toLowerCase().includes(search)

    return matchesStatus && matchesSearch
  })

  // Checkbox helpers. "Select all" works on the tasks currently shown (after filters).
  const allVisibleSelected =
    visibleTasks.length > 0 && visibleTasks.every((task) => selectedIds.includes(task.id))
  const someVisibleSelected = visibleTasks.some((task) => selectedIds.includes(task.id))

  function toggleOne(taskId: number) {
    setSelectedIds((current) =>
      current.includes(taskId)
        ? current.filter((id) => id !== taskId) // already checked -> uncheck
        : [...current, taskId], // not checked -> check
    )
  }

  function toggleAll() {
    setSelectedIds(allVisibleSelected ? [] : visibleTasks.map((task) => task.id))
  }

  // Deletes the given tasks through the API, then reloads the table
  async function deleteTasks(taskIds: number[]) {
    const message =
      taskIds.length === 1 ? t('Delete this task?') : t('Delete {count} tasks?', { count: taskIds.length })
    if (!window.confirm(message)) return

    try {
      await Promise.all(
        taskIds.map(async (id) => {
          const response = await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' })
          if (!response.ok && response.status !== 404) {
            throw new Error(`Server error (${response.status})`)
          }
        }),
      )
    } catch {
      window.alert(t('Could not delete. Is the API running?'))
    }

    setSelectedIds((current) => current.filter((id) => !taskIds.includes(id)))
    setTasks(await fetchTasks())
  }

  // Load the tasks once, when the page opens
  useEffect(() => {
    fetchTasks()
      .then(setTasks)
      .catch(() => setLoadError(t('Could not load tasks. Is the API running?')))
      .finally(() => setIsLoading(false))
  }, [])

  function openAddModal() {
    setEditingTask(null)
    setIsModalOpen(true)
  }

  function openEditModal(task: Task) {
    setEditingTask(task)
    setIsModalOpen(true)
  }

  // Saves the form through the API, then reloads the table.
  // Adding:  POST /api/tasks       -> tasks_create in the database
  // Editing: PUT  /api/tasks/{id}  -> tasks_update in the database
  async function handleSave(newTask: NewTask) {
    const url = editingTask ? `/api/tasks/${editingTask.id}` : '/api/tasks'
    const response = await apiFetch(url, {
      method: editingTask ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTask),
    })

    if (!response.ok) {
      throw new Error(await errorMessage(response, 'Could not save the task'))
    }

    setTasks(await fetchTasks())
    setIsModalOpen(false)
  }

  return (
    <div className="tasks-page">

      <div className="page-header">
        <p className="page-description">
          {t('Everything that needs to get done, across all clients.')}
        </p>

        <button onClick={openAddModal}>{t('+ New Task')}</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {statusTabs.map((tab) => (
            <button
              key={tab.value}
              className={statusFilter === tab.value ? 'status-tab active' : 'status-tab'}
              onClick={() => setStatusFilter(tab.value)}
            >
              {t(tab.label)}{' '}
              <span className="tab-count">
                {tab.value === 'all'
                  ? tasks.length
                  : tasks.filter((task) => task.status === tab.value).length}
              </span>
            </button>
          ))}
        </div>

        <div className="toolbar-filters">
          <input
            type="text"
            placeholder={t('Search tasks...')}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            aria-label={t('Search tasks')}
          />
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="selection-bar">
          <span>{t('{count} selected', { count: selectedIds.length })}</span>
          <button className="danger-button" onClick={() => deleteTasks(selectedIds)}>
            {t('Delete selected')}
          </button>
          <button className="secondary-button" onClick={() => setSelectedIds([])}>
            {t('Clear')}
          </button>
        </div>
      )}

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th className="checkbox-cell">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  ref={(box) => {
                    // the "-" state, like Gmail, when only some are checked
                    if (box) box.indeterminate = someVisibleSelected && !allVisibleSelected
                  }}
                  onChange={toggleAll}
                  aria-label={t('Select all tasks')}
                />
              </th>
              <th>{t('Task')}</th>
              <th>{t('Status')}</th>
              <th>{t('Priority')}</th>
              <th>{t('Due')}</th>
              <th aria-label={t('Actions')}></th>
            </tr>
          </thead>

          <tbody>
            {visibleTasks.map((task) => (
              <tr
                key={task.id}
                className={[
                  task.status === 'done' ? 'task-done' : '',
                  selectedIds.includes(task.id) ? 'selected-row' : '',
                ].join(' ')}
              >
                <td className="checkbox-cell">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(task.id)}
                    onChange={() => toggleOne(task.id)}
                    aria-label={t('Select {name}', { name: task.title })}
                  />
                </td>

                <td>
                  <button className="task-title link-button" onClick={() => openEditModal(task)}>
                    {task.title}
                  </button>
                  <div className="task-meta">
                    {task.project ? `${task.client} · ${task.project}` : task.client}
                  </div>
                </td>

                <td>
                  <span className={`status-badge status-${task.status}`}>
                    {t(statusLabels[task.status])}
                  </span>

                  {task.waiting_on && (
                    <div className="waiting-on">{task.waiting_on}</div>
                  )}
                </td>

                <td>
                  <span className={`priority priority-${task.priority}`}>
                    {t(priorityLabels[task.priority])}
                  </span>
                </td>

                <td className={task.overdue ? 'due-overdue' : ''}>
                  {task.overdue ? `${t('Overdue')}, ${formatDue(task.due_date)}` : formatDue(task.due_date)}
                </td>

                <td className="actions-cell">
                  <button
                    className="icon-button"
                    onClick={() => openEditModal(task)}
                    aria-label={t('Edit {name}', { name: task.title })}
                    title={t('Edit')}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    className="icon-button icon-button-danger"
                    onClick={() => deleteTasks([task.id])}
                    aria-label={t('Delete {name}', { name: task.title })}
                    title={t('Delete')}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                      <path d="M10 11v6M14 11v6" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {isLoading && <p className="empty-state">{t('Loading tasks...')}</p>}
        {loadError && <p className="empty-state">{loadError}</p>}
        {!isLoading && !loadError && visibleTasks.length === 0 && (
          <p className="empty-state">{t('No tasks match these filters.')}</p>
        )}
      </div>

      {isModalOpen && (
        <TaskModal
          key={editingTask?.id ?? 'new'}
          task={editingTask}
          defaultPriority={settings.default_priority}
          onClose={() => setIsModalOpen(false)}
          onSave={handleSave}
        />
      )}

    </div>
  )
}

export default Tasks