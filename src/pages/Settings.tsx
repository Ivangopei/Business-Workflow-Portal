import { useState } from 'react'
import type { FormEvent } from 'react'
import { sendData } from '../api'
import type { User } from '../api'
import type { Settings as SettingsData } from '../data/settings'

const timezones = [
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Phoenix', label: 'Arizona (no daylight saving)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'America/Anchorage', label: 'Alaska Time' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time' },
]

type SettingsProps = {
  user: User
  settings: SettingsData
  onSaved: () => Promise<void> // reloads the user and the settings
}

function Settings({ user, settings, onSaved }: SettingsProps) {
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    setIsSaving(true)
    setMessage(null)
    setError(null)
    try {
      await sendData('PUT', '/api/settings', {
        company_name: form.get('company'),
        timezone: form.get('timezone') || null,
        hours_start: form.get('hours-start'),
        hours_end: form.get('hours-end'),
        default_priority: form.get('priority'),
        default_method: form.get('method'),
        waiting_days: Number(form.get('waiting-days')),
      })
      const name = String(form.get('name')).trim()
      if (name !== user.name) await sendData('PUT', '/api/auth/me', { name })
      await onSaved()
      setMessage('Saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save')
    }
    setIsSaving(false)
  }

  return (
    <form className="settings-page" onSubmit={handleSubmit}>

      <div className="page-header">
        <p className="page-description">
          Your profile, business details, and how Atlas works for you.
        </p>
      </div>

      <section className="settings-card">
        <div className="settings-card-info">
          <h3>Profile</h3>
          <p>Your name appears in the activity history.</p>
        </div>

        <div className="settings-fields">
          <div className="form-field">
            <label htmlFor="full-name">Name</label>
            <input
              id="full-name"
              name="name"
              type="text"
              maxLength={100}
              pattern=".*\S.*"
              title="Type a name"
              defaultValue={user.name}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="email">Email (used to sign in)</label>
            <input id="email" type="email" value={user.email} disabled />
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-info">
          <h3>Business</h3>
          <p>Shared by everyone who uses Atlas. The time zone decides when something is due today or overdue.</p>
        </div>

        <div className="settings-fields">
          <div className="form-field">
            <label htmlFor="company">Company name</label>
            <input id="company" name="company" type="text" maxLength={200} defaultValue={settings.company_name} />
          </div>

          <div className="form-field">
            <label htmlFor="timezone">Time zone</label>
            <select id="timezone" name="timezone" defaultValue={settings.timezone ?? ''}>
              <option value="">Same as the server</option>
              {timezones.map((zone) => (
                <option value={zone.value} key={zone.value}>{zone.label}</option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="hours-start">Business hours</label>
            <div className="form-inline">
              <input id="hours-start" name="hours-start" type="time" defaultValue={settings.hours_start} required />
              <span>to</span>
              <input
                name="hours-end"
                type="time"
                defaultValue={settings.hours_end}
                aria-label="Business hours end"
                required
              />
            </div>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-info">
          <h3>Workflow defaults</h3>
          <p>Starting values for new tasks and follow-ups.</p>
        </div>

        <div className="settings-fields">
          <div className="form-field">
            <label htmlFor="default-priority">Default task priority</label>
            <select id="default-priority" name="priority" defaultValue={settings.default_priority}>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="default-method">Default follow-up method</label>
            <select id="default-method" name="method" defaultValue={settings.default_method}>
              <option value="call">Call</option>
              <option value="email">Email</option>
              <option value="meeting">Meeting</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="waiting-days">Suggest a follow-up when a task has been waiting for</label>
            <div className="form-inline">
              <input
                id="waiting-days"
                name="waiting-days"
                type="number"
                min="1"
                max="365"
                defaultValue={settings.waiting_days}
                className="input-short"
                required
              />
              <span>days</span>
            </div>
          </div>
        </div>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="settings-actions">
        {message && <span role="status">{message}</span>}
        <button type="submit" disabled={isSaving}>{isSaving ? 'Saving...' : 'Save changes'}</button>
      </div>

    </form>
  )
}

export default Settings
