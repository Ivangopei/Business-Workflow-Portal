import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { getData } from '../api'
import type { User } from '../api'
import type { FollowUp } from '../data/followUps'
import type { Settings } from '../data/settings'
import type { Task, TaskPriority } from '../data/tasks'
import { formatDate, formatTime, toDateInput } from '../dates'
import { t } from '../i18n'
import type { Text } from '../i18n'

const priorityLabels: Record<TaskPriority, Text> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
}

const MAX_ROWS = 5 // per section, the rest is behind "View all"

function greeting(): Text {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

type SectionProps = {
  title: string
  link: string
  emptyText: string
  rows: ReactNode[]
}

function Section({ title, link, emptyText, rows }: SectionProps) {
  return (
    <section className="dashboard-section">
      <div className="section-header">
        <h3>{title}</h3>
        <Link className="section-link" to={link}>{t('View all')}</Link>
      </div>

      <div className="dashboard-card">
        {rows.length === 0 ? <p className="dashboard-empty">{emptyText}</p> : rows.slice(0, MAX_ROWS)}
      </div>
    </section>
  )
}

function TaskRow({ task }: { task: Task }) {
  return (
    <div className="task-row">
      <div className="task-content">
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.client}
          {task.overdue && task.due_date && (
            <>
              <span className="task-separator">·</span>
              <span className="due-overdue">{t('Due {date}', { date: formatDate(task.due_date) })}</span>
            </>
          )}
          <span className="task-separator">·</span>
          <span className={`priority-${task.priority}`}>{t(priorityLabels[task.priority])}</span>
        </span>
      </div>
    </div>
  )
}

function FollowUpRow({ followUp }: { followUp: FollowUp }) {
  const due = new Date(followUp.due_at)
  const day = followUp.due_group === 'today' ? t('Today') : formatDate(toDateInput(due))

  return (
    <div className="follow-up-row">
      <div className="follow-up-content">
        <span className="follow-up-name">{followUp.contact}</span>
        <span className="follow-up-company">{followUp.company}</span>
        <span className="follow-up-description">{followUp.subject}</span>
        <span className={followUp.due_group === 'overdue' ? 'follow-up-due due-overdue' : 'follow-up-due'}>
          {followUp.due_group === 'overdue' && `${t('Overdue')}, `}
          {day}, {formatTime(due)}
        </span>
      </div>
    </div>
  )
}

// suggestFollowUp = it has waited too long and nothing is planned with that contact
function WaitingRow({ task, suggestFollowUp }: { task: Task; suggestFollowUp: boolean }) {
  const days = task.waiting_days ?? 0
  const link = `/follow-ups?new=1&contact=${task.waiting_on_contact_id}&subject=${encodeURIComponent(task.title)}`

  return (
    <div className="waiting-row">
      <div className="waiting-content">
        <span className="waiting-company">{task.waiting_on}, {task.client}</span>
        <span className="waiting-for">{t('Waiting for: {title}', { title: task.title })}</span>
        <span className="waiting-since">
          {days === 0 ? t('Since today') : t('Waiting {count} days', { count: days })}
          {task.due_date && `, ${t('due {date}', { date: formatDate(task.due_date) })}`}
        </span>
        {suggestFollowUp && <Link className="section-link" to={link}>{t('Plan a follow-up')}</Link>}
      </div>
    </div>
  )
}

function Dashboard({ user }: { user: User }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [message, setMessage] = useState<string | null>(t('Loading...'))

  useEffect(() => {
    Promise.all([
      getData<Task[]>('/api/tasks'),
      getData<FollowUp[]>('/api/followups'),
      getData<Settings>('/api/settings'),
    ])
      .then(([allTasks, allFollowUps, allSettings]) => {
        setSettings(allSettings)
        setTasks(allTasks)
        setFollowUps(allFollowUps)
        setMessage(null)
      })
      .catch(() => setMessage(t('Could not load the dashboard.')))
  }, [])

  const today = settings?.today // in the business's time zone
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const overdueTasks = openTasks.filter((task) => task.overdue)
  const todayTasks = openTasks.filter((task) => !task.overdue && task.due_date === today)
  const waitingTasks = openTasks.filter((task) => task.status === 'waiting')
  const dueFollowUps = followUps.filter((item) => ['overdue', 'today', 'this-week'].includes(item.due_group))

  function shouldFollowUp(task: Task): boolean {
    const isPlanned = followUps.some(
      (item) => item.contact_id === task.waiting_on_contact_id && item.due_group !== 'completed' && item.due_group !== 'overdue',
    )
    return !isPlanned && (task.waiting_days ?? 0) >= (settings?.waiting_days ?? Infinity)
  }

  const summary: { label: Text; count: number }[] = [
    { label: 'Open Tasks', count: openTasks.length },
    { label: 'Due Today', count: todayTasks.length },
    { label: 'Follow-ups This Week', count: dueFollowUps.length },
    { label: 'Waiting On', count: waitingTasks.length },
  ]

  return (
    <div className="dashboard-page">

      <div className="dashboard-header">
        <h2>{t(greeting())}, {user.name}. {t("Here's what needs your attention.")}</h2>
      </div>

      {message ? (
        <p className="empty-state">{message}</p>
      ) : (
        <>
          <div className="summary-grid">
            {summary.map((card) => (
              <div className="summary-card" key={card.label}>
                <span className="summary-label">{t(card.label)}</span>
                <span className="summary-number">{card.count}</span>
              </div>
            ))}
          </div>

          <div className="dashboard-grid">
            <Section
              title={t("Today's Tasks")}
              link="/tasks"
              emptyText={t('Nothing due today.')}
              rows={todayTasks.map((task) => <TaskRow task={task} key={task.id} />)}
            />
            <Section
              title={t('Follow-ups')}
              link="/follow-ups"
              emptyText={t('No follow-ups this week.')}
              rows={dueFollowUps.map((item) => <FollowUpRow followUp={item} key={item.id} />)}
            />
          </div>

          <div className="dashboard-grid">
            <Section
              title={t('Overdue Tasks')}
              link="/tasks"
              emptyText={t('Nothing is overdue.')}
              rows={overdueTasks.map((task) => <TaskRow task={task} key={task.id} />)}
            />
            <Section
              title={t('Waiting On')}
              link="/tasks"
              emptyText={t('Not waiting on anyone.')}
              rows={waitingTasks.map((task) => (
                <WaitingRow task={task} suggestFollowUp={shouldFollowUp(task)} key={task.id} />
              ))}
            />
          </div>
        </>
      )}

    </div>
  )
}

export default Dashboard
