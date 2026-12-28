import { useEffect, useState } from 'react'
import { getData, sendData } from '../api'
import FormModal from '../components/FormModal'
import { formatDate, formatTime, toDateInput } from '../dates'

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

const tabs: { value: ActivityType | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'client', label: 'Clients' },
  { value: 'contact', label: 'Contacts' },
  { value: 'project', label: 'Projects' },
  { value: 'task', label: 'Tasks' },
  { value: 'follow-up', label: 'Follow-ups' },
  { value: 'document', label: 'Documents' },
  { value: 'note', label: 'Notes' },
]

const typeLabels: Record<ActivityType, string> = {
  task: 'Task',
  'follow-up': 'Follow-up',
  client: 'Client',
  contact: 'Contact',
  project: 'Project',
  document: 'Document',
  note: 'Note',
}

function dayLabel(event: ActivityEvent): string {
  const day = toDateInput(new Date(event.happened_at))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)

  if (day === toDateInput(new Date())) return 'Today'
  if (day === toDateInput(yesterday)) return 'Yesterday'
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
      .catch(() => setLoadError('Could not load clients.'))
  }, [])

  async function handleSave(form: FormData) {
    await sendData('POST', '/api/activity/notes', {
      client_id: Number(clientId),
      text: String(form.get('text')).trim(),
    })
    await onSaved()
  }

  return (
    <FormModal title="Add note" saveLabel="Add note" loadError={loadError} onClose={onClose} onSave={handleSave}>
      <div className="form-field">
        <label htmlFor="note-client">Client</label>
        <select id="note-client" value={clientId} onChange={(event) => setClientId(event.target.value)} required>
          <option value="" disabled>Pick a client</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="form-field">
        <label htmlFor="note-text">Note</label>
        <textarea
          id="note-text"
          name="text"
          rows={5}
          maxLength={2000}
          placeholder="e.g. Called about start dates. They'll answer on Friday."
          required
        />
      </div>
    </FormModal>
  )
}

function Activity() {
  const [events, setEvents] = useState<ActivityEvent[]>([])
  const [message, setMessage] = useState<string | null>('Loading activity...')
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
      window.alert('Could not load older activity. Try again.')
    }
  }

  async function deleteNote(note: ActivityEvent) {
    if (!window.confirm(`Delete this note about ${note.target}?`)) return
    try {
      await sendData('DELETE', `/api/activity/notes/${note.id}`)
      showFirstPage(await fetchPage())
    } catch {
      window.alert('Could not delete the note. Refresh the page and try again.')
    }
  }

  const days = [...new Set(events.map(dayLabel))]

  return (
    <div className="activity-page">

      <div className="page-header">
        <p className="page-description">
          A history of changes and notes across all clients.
        </p>

        <button onClick={() => setIsModalOpen(true)}>+ Add Note</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.label}
              className={type === tab.value ? 'status-tab active' : 'status-tab'}
              onClick={() => setType(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search activity..."
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label="Search activity"
        />
      </div>

      {message && <p className="empty-state">{message}</p>}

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
                      {event.action} <strong>{event.target}</strong>
                    </p>

                    <p className="activity-context">
                      {[typeLabels[event.type], event.context, event.user_name && `by ${event.user_name}`]
                        .filter(Boolean)
                        .join(', ')}
                    </p>

                    {event.detail && <p className="activity-detail">{event.detail}</p>}

                    {event.type === 'note' && (
                      <button className="text-button" onClick={() => deleteNote(event)}>Delete note</button>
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
        <button className="secondary-button" onClick={showOlder}>Show older</button>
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
