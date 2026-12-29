import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getData, sendData } from '../api'
import FormModal from '../components/FormModal'
import RowActions from '../components/RowActions'
import type { FollowUp, FollowUpGroup, FollowUpMethod } from '../data/followUps'
import type { Settings } from '../data/settings'
import { formatDate, formatTime, toDateInput, toTimeInput } from '../dates'
import { t } from '../i18n'
import type { Text } from '../i18n'

const upcomingGroups: { key: FollowUpGroup; label: Text }[] = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'this-week', label: 'This week' },
  { key: 'later', label: 'Later' },
]

const methodLabels: Record<FollowUpMethod, Text> = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
}

// today's follow-ups only show the time
function formatDue(followUp: FollowUp): string {
  const date = new Date(followUp.due_at)
  if (followUp.due_group === 'today') return formatTime(date)
  return `${formatDate(toDateInput(date))}, ${formatTime(date)}`
}

type ContactOption = { id: number; name: string; company: string }

type FollowUpModalProps = {
  followUp: FollowUp | null // null = adding a new follow-up
  suggestion: { contactId: string; subject: string } // fills in a new follow-up, from the dashboard
  settings: Settings
  onClose: () => void
  onSaved: () => Promise<void>
}

function FollowUpModal({ followUp, suggestion, settings, onClose, onSaved }: FollowUpModalProps) {
  const [contacts, setContacts] = useState<ContactOption[]>([])
  const [contactId, setContactId] = useState(followUp ? String(followUp.contact_id) : suggestion.contactId)
  const [loadError, setLoadError] = useState<string | null>(null)
  const due = followUp ? new Date(followUp.due_at) : null
  const [time, setTime] = useState(due ? toTimeInput(due) : settings.hours_start)
  const isOutsideHours = time !== '' && (time < settings.hours_start || time > settings.hours_end)

  useEffect(() => {
    getData<ContactOption[]>('/api/contacts')
      .then(setContacts)
      .catch(() => setLoadError(t('Could not load contacts.')))
  }, [])

  async function handleSave(form: FormData) {
    const data = {
      contact_id: Number(contactId),
      subject: String(form.get('subject')).trim(),
      method: form.get('method'),
      // local date and time -> one exact moment, so time zones can't shift it
      due_at: new Date(`${form.get('date')}T${time}`).toISOString(),
    }
    if (followUp) await sendData('PUT', `/api/followups/${followUp.id}`, data)
    else await sendData('POST', '/api/followups', data)
    await onSaved()
  }

  return (
    <FormModal
      title={followUp ? t('Edit follow-up') : t('New follow-up')}
      saveLabel={followUp ? t('Save changes') : t('Add follow-up')}
      loadError={loadError}
      onClose={onClose}
      onSave={handleSave}
    >
      <div className="form-field">
        <label htmlFor="followup-subject">{t('What is it about?')}</label>
        <input
          id="followup-subject"
          name="subject"
          type="text"
          placeholder={t('e.g. Check on signed job descriptions')}
          defaultValue={followUp?.subject ?? suggestion.subject}
          required
          autoFocus
        />
      </div>

      <div className="form-field">
        <label htmlFor="followup-contact">{t('Person')}</label>
        <select id="followup-contact" value={contactId} onChange={(event) => setContactId(event.target.value)} required>
          <option value="" disabled>{t('Pick a contact')}</option>
          {contacts.map((contact) => (
            <option value={contact.id} key={contact.id}>{contact.name}, {contact.company}</option>
          ))}
        </select>
      </div>

      <div className="form-field">
        <label htmlFor="followup-method">{t('How')}</label>
        <select id="followup-method" name="method" defaultValue={followUp?.method ?? settings.default_method}>
          <option value="call">{t('Call')}</option>
          <option value="email">{t('Email')}</option>
          <option value="meeting">{t('Meeting')}</option>
        </select>
      </div>

      <div className="form-row">
        <div className="form-field">
          <label htmlFor="followup-date">{t('Date')}</label>
          <input id="followup-date" name="date" type="date" defaultValue={due ? toDateInput(due) : ''} required />
        </div>

        <div className="form-field">
          <label htmlFor="followup-time">{t('Time')}</label>
          <input id="followup-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} required />
        </div>
      </div>

      {isOutsideHours && <p className="form-hint">{t('This is outside your business hours.')}</p>}
    </FormModal>
  )
}

function FollowUps({ settings }: { settings: Settings }) {
  const [params, setParams] = useSearchParams()
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(params.has('new'))
  const [editingFollowUp, setEditingFollowUp] = useState<FollowUp | null>(null) // null = adding
  const [showCompleted, setShowCompleted] = useState(params.has('done'))
  const [searchText, setSearchText] = useState(params.get('q') ?? '') // filled in when coming from the search page

  useEffect(() => {
    getData<FollowUp[]>('/api/followups')
      .then(setFollowUps)
      .catch(() => setLoadError(t('Could not load follow-ups.')))
      .finally(() => setIsLoading(false))
  }, [])

  async function reload() {
    setFollowUps(await getData<FollowUp[]>('/api/followups'))
  }

  function openModal(followUp: FollowUp | null) {
    setEditingFollowUp(followUp)
    setIsModalOpen(true)
  }

  function closeModal() {
    setIsModalOpen(false)
    // so a refresh doesn't open the form again
    setParams((current) => {
      for (const name of ['new', 'contact', 'subject']) current.delete(name)
      return current
    }, { replace: true })
  }

  async function setDone(followUp: FollowUp, done: boolean) {
    try {
      await sendData('PUT', `/api/followups/${followUp.id}/done`, { done })
      await reload()
    } catch {
      window.alert(t('Could not update the follow-up. Refresh the page and try again.'))
    }
  }

  async function handleDelete(followUp: FollowUp) {
    if (!window.confirm(t('Delete "{name}"?', { name: followUp.subject }))) return
    try {
      await sendData('DELETE', `/api/followups/${followUp.id}`)
      await reload()
    } catch {
      window.alert(t('Could not delete the follow-up. Refresh the page and try again.'))
    }
  }

  const search = searchText.trim().toLowerCase()
  const matches = followUps.filter((item) =>
    [item.subject, item.contact, item.company].some((text) => text.toLowerCase().includes(search)),
  )

  const groups: typeof upcomingGroups = showCompleted
    ? [{ key: 'completed', label: 'Completed' }]
    : upcomingGroups
  const visible = matches.filter((item) => (item.due_group === 'completed') === showCompleted)

  return (
    <div className="followups-page">

      <div className="page-header">
        <p className="page-description">
          {t('People you need to get back to, sorted by when.')}
        </p>

        <button onClick={() => openModal(null)}>{t('+ New Follow-up')}</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          <button className={showCompleted ? 'status-tab' : 'status-tab active'} onClick={() => setShowCompleted(false)}>
            {t('Upcoming')}
          </button>
          <button className={showCompleted ? 'status-tab active' : 'status-tab'} onClick={() => setShowCompleted(true)}>
            {t('Completed')}
          </button>
        </div>

        <input
          type="text"
          placeholder={t('Search follow-ups...')}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label={t('Search follow-ups')}
        />
      </div>

      {isLoading && <p className="empty-state">{t('Loading follow-ups...')}</p>}
      {loadError && <p className="empty-state">{loadError}</p>}
      {!isLoading && !loadError && visible.length === 0 && (
        <p className="empty-state">{t('No follow-ups to show.')}</p>
      )}

      {groups.map((group) => {
        const items = visible.filter((item) => item.due_group === group.key)
        if (items.length === 0) return null

        return (
          <section className={`followup-group group-${group.key}`} key={group.key}>
            <h3 className="followup-group-title">
              {t(group.label)}
              <span className="followup-count">{items.length}</span>
            </h3>

            <div className="followup-list">
              {items.map((item) => (
                <div className="followup-row" key={item.id}>
                  <span className={`method-pill method-${item.method}`}>
                    {t(methodLabels[item.method])}
                  </span>

                  <div>
                    <div className="followup-subject">{item.subject}</div>
                    <div className="followup-person">
                      {item.contact}, {item.company}
                    </div>
                  </div>

                  <div className="followup-timing">
                    <div className="followup-due">{formatDue(item)}</div>
                    <div className="followup-last">
                      {item.last_contacted_on
                        ? t('Last contact {date}', { date: formatDate(item.last_contacted_on) })
                        : t('Last contact never')}
                    </div>
                  </div>

                  <div className="followup-actions">
                    <button className="secondary-button" onClick={() => setDone(item, !showCompleted)}>
                      {showCompleted ? t('Undo') : t('Mark done')}
                    </button>
                    <RowActions
                      name={item.subject}
                      onEdit={() => openModal(item)}
                      onDelete={() => handleDelete(item)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {isModalOpen && (
        <FollowUpModal
          followUp={editingFollowUp}
          suggestion={{ contactId: params.get('contact') ?? '', subject: params.get('subject') ?? '' }}
          settings={settings}
          onClose={closeModal}
          onSaved={async () => {
            await reload()
            closeModal()
          }}
        />
      )}

    </div>
  )
}

export default FollowUps
