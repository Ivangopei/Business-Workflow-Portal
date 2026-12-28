import { useEffect, useState } from 'react'
import { getData, sendData } from '../api'
import FormModal from '../components/FormModal'
import { formatDate, formatTime, toDateInput } from '../dates'
import { fromApi, t } from '../i18n'
import type { Text } from '../i18n'

type ActivityType = 'task' | 'follow-up' | 'client' | 'contact' | 'project' | 'document' | 'note'

// one row from GET /api/activity
type ActivityEvent = {
  id: number
  happened_at: string
  type: ActivityType
  action: string
  target: string
  context: string | null
  detail: string | null
  user_name: string | null
}

const PAGE_SIZE = 50 // same as activity_list

const tabs: { value: ActivityType | ''; label: Text }[] = [
  { value: '', label: 'All' },
  { value: 'client', label: 'Clients' },
  { value: 'contact', label: 'Contacts' },
  { value: 'project', label: 'Projects' },
  { value: 'task', label: 'Tasks' },
  { value: 'follow-up', label: 'Follow-ups' },
  { value: 'document', label: 'Documents' },
  { value: 'note', label: 'Notes' },
]

const typeLabels: Record<ActivityType, Text> = {
  task: 'Task',
  'follow-up': 'Follow-up',
  client: 'Client',
  contact: 'Contact',
  project: 'Project',
  document: 'Document',
  note: 'Note',
}

// the words the database uses for a status or a client type
const contextWords: Record<string, Text> = {
  Business: 'Business',
  Individual: 'Individual',
  active: 'Active',
  waiting: 'Waiting on client',
  onboarding: 'Onboarding',
  'on hold': 'On hold',
  completed: 'Completed',
  received: 'Received',
  missing: 'Missing',
}

// the history is saved in english, e.g. "ABC Manufacturing, active to on hold".
// names stay as they are.
function contextLabel(event: ActivityEvent): string {
  const context = event.context ?? ''
  const word = (text: string) => (contextWords[text] ? t(contextWords[text]) : text)
  if (event.action !== 'Changed status of') return event.type === 'client' ? word(context) : context

  const change = context.match(/^(.*), ([a-z ]+) to ([a-z ]+)$/)
  if (!change) return context
  const [, name, from, to] = change
  return `${event.type === 'client' ? word(name) : name}, ${word(from)} → ${word(to)}`
}

function dayLabel(event: ActivityEvent): string {
  const day = toDateInput(new Date(event.happened_at))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)

  if (day === toDateInput(new Date())) return t('Today')
  if (day === toDateInput(yesterday)) return t('Yesterday')
  return formatDate(day)
}

type NoteModalProps = {
  onClose: () => void
  onSaved: () => Promise<void>
}

function NoteModal({ onClose, onSaved }: NoteModalProps) {
  const [clients, setClients] = useState<{ id: number; name: string }[]>([])
  const [clientId, setClientId] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    getData<{ id: number; name: string }[]>('/api/clients')
      .then(setClients)
      .catch(() => setLoadError(t('Could not load clients.')))
  }, [])

  async function handleSave(form: FormData) {
    await sendData('POST', '/api/activity/notes', {
      client_id: Number(clientId),
      text: String(form.get('text')).trim(),
    })
    await onSaved()
  }

  return (
    <FormModal title={t('Add note')} saveLabel={t('Add note')} loadError={loadError} onClose={onClose} onSave={handleSave}>
      <div className="form-field">
        <label htmlFor="note-client">{t('Client')}</label>
        <select id="note-client" value={clientId} onChange={(event) => setClientId(event.target.value)} required>
          <option value="" disabled>{t('Pick a client')}</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="form-field">
        <label htmlFor="note-text">{t('Note')}</label>
        <textarea
          id="note-text"
          name="text"
          rows={5}
          maxLength={2000}
          placeholder={t("e.g. Called about start dates. They'll answer on Friday.")}
          required
        />
      </div>
    </FormModal>
  )
}

function Activity() {
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [message, setMessage] = useState<Text | null>('Loading activity...')
  const [hasMore, setHasMore] = useState(false)
  const [type, setType] = useState<ActivityType | ''>('')
  const [searchText, setSearchText] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)

  function fetchPage(beforeId?: number) {
    const params = new URLSearchParams()
    if (type) params.set('type', type)
    if (searchText.trim()) params.set('search', searchText.trim())
    if (beforeId) params.set('before_id', String(beforeId))
    return getData<ActivityEvent[]>(`/api/activity?${params}`)
  }

  function showFirstPage(rows: ActivityEvent[]) {
    setEvents(rows)
    setHasMore(rows.length === PAGE_SIZE)
    setMessage(rows.length === 0 ? 'No activity to show.' : null)
  }

  useEffect(() => {
    let isCurrent = true
    // wait until the typing stops
    const timer = setTimeout(() => {
      fetchPage()
        .then((rows) => isCurrent && showFirstPage(rows))
        .catch(() => isCurrent && setMessage('Could not load the activity.'))
    }, 200)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, searchText])

  async function showOlder() {
    try {
      const older = await fetchPage(events[events.length - 1].id)
      setEvents([...events, ...older])
      setHasMore(older.length === PAGE_SIZE)
    } catch {
      window.alert(t('Could not load older activity. Try again.'))
    }
  }

  async function deleteNote(note: ActivityEvent) {
    if (!window.confirm(t('Delete this note about {name}?', { name: note.target }))) return
    try {
      await sendData('DELETE', `/api/activity/notes/${note.id}`)
      showFirstPage(await fetchPage())
    } catch {
      window.alert(t('Could not delete the note. Refresh the page and try again.'))
    }
  }

  const days = [...new Set(events.map(dayLabel))]

  return (
    <div className="activity-page">

      <div className="page-header">
        <p className="page-description">
          {t('A history of changes and notes across all clients.')}
        </p>

        <button onClick={() => setIsModalOpen(true)}>{t('+ Add Note')}</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.label}
              className={type === tab.value ? 'status-tab active' : 'status-tab'}
              onClick={() => setType(tab.value)}
            >
              {t(tab.label)}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder={t('Search activity...')}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label={t('Search activity')}
        />
      </div>

      {message && <p className="empty-state">{t(message)}</p>}

      {!message && days.map((day) => (
        <section className="activity-day" key={day}>
          <h3 className="activity-day-title">{day}</h3>

          <div className="activity-card">
            <ul className="activity-timeline">
              {events.filter((event) => dayLabel(event) === day).map((event) => (
                <li className="activity-item" key={event.id}>
                  <span className={`activity-dot dot-${event.type}`} />

                  <div className="activity-body">
                    <p className="activity-text">
                      {fromApi(event.action)} <strong>{event.target}</strong>
                    </p>

                    <p className="activity-context">
                      {[t(typeLabels[event.type]), contextLabel(event), event.user_name && t('by {name}', { name: event.user_name })]
                        .filter(Boolean)
                        .join(', ')}
                    </p>

                    {event.detail && <p className="activity-detail">{event.detail}</p>}

                    {event.type === 'note' && (
                      <button className="text-button" onClick={() => deleteNote(event)}>{t('Delete note')}</button>
                    )}
                  </div>

                  <span className="activity-time">{formatTime(new Date(event.happened_at))}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      {!message && hasMore && (
        <button className="secondary-button" onClick={showOlder}>{t('Show older')}</button>
      )}

      {isModalOpen && (
        <NoteModal
          onClose={() => setIsModalOpen(false)}
          onSaved={async () => {
            showFirstPage(await fetchPage())
            setIsModalOpen(false)
          }}
        />
      )}

    </div>
  )
}

export default Activity
