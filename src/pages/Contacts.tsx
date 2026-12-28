import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiFetch, errorMessage } from '../api'
import { t } from '../i18n'

// One row from GET /api/contacts
type Contact = {
  id: number
  name: string
  role: string | null
  email: string | null
  phone: string | null
  is_primary: boolean
  last_contacted_on: string | null
  client_id: number
  company: string
}

// What POST / PUT /api/contacts expects
type NewContact = {
  client_id: number
  name: string
  role: string | null
  email: string | null
  phone: string | null
  is_primary: boolean
}

type ClientOption = { id: number; name: string }

async function fetchContacts(): Promise<Contact[]> {
  const response = await apiFetch('/api/contacts')
  if (!response.ok) throw new Error(`Server error (${response.status})`)
  return response.json()
}

type ContactModalProps = {
  contact: Contact | null // null = adding a new contact, a contact = editing that contact
  onClose: () => void
  onSave: (contact: NewContact) => Promise<void>
}

// One popup for both "Add contact" and "Edit contact".
// When editing, every field starts filled in with the contact's current info.
function ContactModal({ contact, onClose, onSave }: ContactModalProps) {
  const isEditing = contact !== null
  const [clientId, setClientId] = useState(contact ? String(contact.client_id) : '')
  const [clients, setClients] = useState<ClientOption[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Load the company dropdown once, when the modal opens
  useEffect(() => {
    apiFetch('/api/clients')
      .then((r) => r.json())
      .then(setClients)
      .catch(() => setError(t('Could not load companies. Is the API running?')))
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    const newContact: NewContact = {
      client_id: Number(clientId),
      name: String(form.get('name')).trim(),
      role: String(form.get('role') ?? '').trim() || null,
      email: String(form.get('email') ?? '').trim() || null,
      phone: String(form.get('phone') ?? '').trim() || null,
      is_primary: form.get('isPrimary') === 'on',
    }

    setIsSaving(true)
    setError(null)
    try {
      await onSave(newContact)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save the contact'))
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
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="contact-modal-title">
        <div className="modal-header">
          <h3 id="contact-modal-title">{isEditing ? t('Edit contact') : t('Add contact')}</h3>
          <button className="modal-close" onClick={onClose} aria-label={t('Close')}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-field">
              <label htmlFor="contact-name">{t('Full name')}</label>
              <input
                id="contact-name"
                name="name"
                type="text"
                required
                autoFocus
                defaultValue={contact?.name}
              />
            </div>

            <div className="form-field">
              <label htmlFor="contact-company">{t('Company')}</label>
              <select
                id="contact-company"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                required
              >
                <option value="" disabled>{t('Pick a company')}</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="contact-role">{t('Role')}</label>
              <input
                id="contact-role"
                name="role"
                type="text"
                placeholder={t('e.g. HR Manager')}
                defaultValue={contact?.role ?? ''}
              />
            </div>

            <div className="form-field">
              <label htmlFor="contact-email">{t('Email')}</label>
              <input
                id="contact-email"
                name="email"
                type="email"
                placeholder="name@company.com"
                defaultValue={contact?.email ?? ''}
              />
            </div>

            <div className="form-field">
              <label htmlFor="contact-phone">{t('Phone')}</label>
              <input
                id="contact-phone"
                name="phone"
                type="tel"
                placeholder="(555) 123-4567"
                defaultValue={contact?.phone ?? ''}
              />
            </div>

            <label className="checkbox-option">
              <input type="checkbox" name="isPrimary" defaultChecked={contact?.is_primary ?? false} />
              {t('Primary contact for this company')}
            </label>
          </div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>{t('Cancel')}</button>
            <button type="submit" disabled={isSaving}>
              {isSaving ? t('Saving...') : isEditing ? t('Save changes') : t('Add contact')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Contacts() {
  const [params] = useSearchParams()
  const [contacts, setContacts] = useState<Contact[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingContact, setEditingContact] = useState<Contact | null>(null) // null = adding
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  const [companyFilter, setCompanyFilter] = useState('all')
  const [searchText, setSearchText] = useState(params.get('q') ?? '') // filled in when coming from the search page

  // Every company that has contacts, each one only once, for the filter dropdown
  const companies = [...new Set(contacts.map((contact) => contact.company))]

  const search = searchText.trim().toLowerCase()

  // The contacts to show in the table: a contact must pass every filter
  const visibleContacts = contacts.filter((contact) => {
    const matchesCompany = companyFilter === 'all' || contact.company === companyFilter
    const matchesSearch =
      search === '' ||
      contact.name.toLowerCase().includes(search) ||
      contact.company.toLowerCase().includes(search) ||
      (contact.role ?? '').toLowerCase().includes(search) ||
      (contact.email ?? '').toLowerCase().includes(search) ||
      (contact.phone ?? '').toLowerCase().includes(search)

    return matchesCompany && matchesSearch
  })

  // Checkbox helpers. "Select all" works on the contacts currently shown (after filters).
  const allVisibleSelected =
    visibleContacts.length > 0 && visibleContacts.every((contact) => selectedIds.includes(contact.id))
  const someVisibleSelected = visibleContacts.some((contact) => selectedIds.includes(contact.id))

  function toggleOne(contactId: number) {
    setSelectedIds((current) =>
      current.includes(contactId)
        ? current.filter((id) => id !== contactId) // already checked -> uncheck
        : [...current, contactId], // not checked -> check
    )
  }

  function toggleAll() {
    setSelectedIds(allVisibleSelected ? [] : visibleContacts.map((contact) => contact.id))
  }

  // Deletes the given contacts through the API, then reloads the table.
  // Some deletes can be refused (a task is waiting on that contact), so
  // collect those messages and show them together at the end.
  async function deleteContacts(contactIds: number[]) {
    const message =
      contactIds.length === 1
        ? t('Delete this contact? Their follow-ups will be deleted too.')
        : t('Delete {count} contacts? Their follow-ups will be deleted too.', { count: contactIds.length })
    if (!window.confirm(message)) return

    const problems: string[] = []

    await Promise.all(
      contactIds.map(async (id) => {
        try {
          const response = await apiFetch(`/api/contacts/${id}`, { method: 'DELETE' })
          if (!response.ok && response.status !== 404) {
            const name = contacts.find((contact) => contact.id === id)?.name ?? `${t('Contact')} ${id}`
            problems.push(`${name}: ${await errorMessage(response, 'Could not delete')}`)
          }
        } catch {
          problems.push(t('Could not delete. Is the API running?'))
        }
      }),
    )

    if (problems.length > 0) window.alert(problems.join('\n'))

    setSelectedIds((current) => current.filter((id) => !contactIds.includes(id)))
    setContacts(await fetchContacts())
  }

  // Load the contacts once, when the page opens
  useEffect(() => {
    fetchContacts()
      .then(setContacts)
      .catch(() => setLoadError(t('Could not load contacts. Is the API running?')))
      .finally(() => setIsLoading(false))
  }, [])

  function openAddModal() {
    setEditingContact(null)
    setIsModalOpen(true)
  }

  function openEditModal(contact: Contact) {
    setEditingContact(contact)
    setIsModalOpen(true)
  }

  // Saves the form through the API, then reloads the table.
  // Adding:  POST /api/contacts       -> contacts_create in the database
  // Editing: PUT  /api/contacts/{id}  -> contacts_update in the database
  async function handleSave(newContact: NewContact) {
    const url = editingContact ? `/api/contacts/${editingContact.id}` : '/api/contacts'
    const response = await apiFetch(url, {
      method: editingContact ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newContact),
    })

    if (!response.ok) {
      throw new Error(await errorMessage(response, 'Could not save the contact'))
    }

    setContacts(await fetchContacts())
    setIsModalOpen(false)
  }

  return (
    <div className="contacts-page">

      <div className="page-header">
        <p className="page-description">
          {t('Manage the people you work with.')}
        </p>

        <button onClick={openAddModal}>{t('+ Add Contact')}</button>
      </div>

      <div className="page-toolbar">
        <div className="toolbar-filters">
          <select
            value={companyFilter}
            onChange={(event) => setCompanyFilter(event.target.value)}
            aria-label={t('Filter by company')}
          >
            <option value="all">{t('All companies')}</option>
            {companies.map((company) => (
              <option key={company} value={company}>{company}</option>
            ))}
          </select>

          <input
            type="text"
            placeholder={t('Search contacts...')}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            aria-label={t('Search contacts')}
          />
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="selection-bar">
          <span>{t('{count} selected', { count: selectedIds.length })}</span>
          <button className="danger-button" onClick={() => deleteContacts(selectedIds)}>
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
                  aria-label={t('Select all contacts')}
                />
              </th>
              <th>{t('Name')}</th>
              <th>{t('Company')}</th>
              <th>{t('Role')}</th>
              <th>{t('Contact')}</th>
              <th aria-label={t('Actions')}></th>
            </tr>
          </thead>

          <tbody>
            {visibleContacts.map((contact) => (
              <tr key={contact.id} className={selectedIds.includes(contact.id) ? 'selected-row' : ''}>
                <td className="checkbox-cell">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(contact.id)}
                    onChange={() => toggleOne(contact.id)}
                    aria-label={t('Select {name}', { name: contact.name })}
                  />
                </td>

                <td>
                  <button className="contact-name link-button" onClick={() => openEditModal(contact)}>
                    {contact.name}
                  </button>{' '}
                  {contact.is_primary && (
                    <span className="status-badge status-active">{t('Primary')}</span>
                  )}
                </td>

                <td>{contact.company}</td>

                <td>{contact.role ?? '—'}</td>

                <td>
                  <div className="contact-info">
                    <span>{contact.email ?? '—'}</span>
                    <span>{contact.phone ?? '—'}</span>
                  </div>
                </td>

                <td className="actions-cell">
                  <button
                    className="icon-button"
                    onClick={() => openEditModal(contact)}
                    aria-label={t('Edit {name}', { name: contact.name })}
                    title={t('Edit')}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    className="icon-button icon-button-danger"
                    onClick={() => deleteContacts([contact.id])}
                    aria-label={t('Delete {name}', { name: contact.name })}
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

        {isLoading && <p className="empty-state">{t('Loading contacts...')}</p>}
        {loadError && <p className="empty-state">{loadError}</p>}
        {!isLoading && !loadError && visibleContacts.length === 0 && (
          <p className="empty-state">{t('No contacts match these filters.')}</p>
        )}
      </div>

      {isModalOpen && (
        <ContactModal
          key={editingContact?.id ?? 'new'}
          contact={editingContact}
          onClose={() => setIsModalOpen(false)}
          onSave={handleSave}
        />
      )}

    </div>
  )
}

export default Contacts