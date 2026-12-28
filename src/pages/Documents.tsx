import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getData, sendData, uploadFile } from '../api'
import FormModal from '../components/FormModal'
import RowActions from '../components/RowActions'
import type { Settings } from '../data/settings'
import { formatDate } from '../dates'
import { fromApi, t } from '../i18n'
import type { Text } from '../i18n'

type DocumentStatus = 'received' | 'waiting' | 'missing' | 'expiring'

// one row from GET /api/documents
type ClientDocument = {
  id: number
  name: string
  category: string
  status: DocumentStatus
  requested_on: string | null
  received_on: string | null
  expires_on: string | null
  client_id: number
  client: string
  file_name: string | null
  file_size: number | null
}

type ClientOption = { id: number; name: string }

const statusLabels: Record<DocumentStatus, Text> = {
  received: 'Received',
  waiting: 'Waiting on client',
  missing: 'Missing',
  expiring: 'Expiring soon',
}

const statusTabs: (DocumentStatus | 'all')[] = ['all', 'received', 'waiting', 'missing', 'expiring']

const categories: Text[] = ['Contract', 'Form', 'License', 'Insurance', 'Tax', 'Report', 'ID', 'Other']

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

type FileCellProps = {
  document: ClientDocument
  uploadsOn: boolean
  onChanged: () => Promise<void>
}

// the file of one document: upload, download, replace or remove it
function FileCell({ document, uploadsOn, onChanged }: FileCellProps) {
  const picker = useRef<HTMLInputElement>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function run(action: () => Promise<void>) {
    setIsBusy(true)
    try {
      await action()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : t('Something went wrong. Try again.'))
    }
    setIsBusy(false)
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same file can be picked again
    if (file) run(async () => {
      await uploadFile(document.id, file)
      await onChanged()
    })
  }

  async function download() {
    const { url } = await getData<{ url: string }>(`/api/documents/${document.id}/file`)
    window.location.assign(url) // downloads, so the page stays open
  }

  async function handleRemove() {
    if (!window.confirm(t('Remove the file {name}? The document stays in the list.', { name: document.file_name ?? '' }))) return
    await run(async () => {
      await sendData('DELETE', `/api/documents/${document.id}/file`)
      await onChanged()
    })
  }

  if (isBusy) return <span className="document-category">{t('Working...')}</span>
  if (!uploadsOn && !document.file_name) return <>—</>

  return (
    <div className="file-cell">
      {document.file_name && (
        <button className="link-button" onClick={() => run(download)} title={t('Download')}>
          {document.file_name}
        </button>
      )}
      <div className="file-actions">
        {document.file_size !== null && <span>{formatSize(document.file_size)}</span>}
        {uploadsOn && (
          <button
            className="text-button"
            onClick={() => picker.current?.click()}
            aria-label={t(document.file_name ? 'Replace file for {name}' : 'Upload file for {name}', { name: document.name })}
          >
            {document.file_name ? t('Replace') : t('Upload file')}
          </button>
        )}
        {document.file_name && (
          <button className="text-button" onClick={handleRemove} aria-label={t('Remove file from {name}', { name: document.name })}>
            {t('Remove')}
          </button>
        )}
      </div>
      <input ref={picker} type="file" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx" onChange={handlePick} hidden />
    </div>
  )
}

type DocumentModalProps = {
  document: ClientDocument | null // null = adding a new document
  onClose: () => void
  onSaved: () => Promise<void>
}

function DocumentModal({ document, onClose, onSaved }: DocumentModalProps) {
  const [clients, setClients] = useState<ClientOption[]>([])
  const [clientId, setClientId] = useState(document ? String(document.client_id) : '')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    getData<ClientOption[]>('/api/clients')
      .then(setClients)
      .catch(() => setLoadError(t('Could not load clients.')))
  }, [])

  async function handleSave(form: FormData) {
    const data = {
      client_id: Number(clientId),
      name: String(form.get('name')).trim(),
      category: form.get('category'),
      status: form.get('status'),
      expires_on: form.get('expires') || null,
    }
    if (document) await sendData('PUT', `/api/documents/${document.id}`, data)
    else await sendData('POST', '/api/documents', data)
    await onSaved()
  }

  // "expiring" is worked out from the date, so it's saved as received
  const status = document?.status === 'expiring' ? 'received' : document?.status

  return (
    <FormModal
      title={document ? t('Edit document') : t('Add document')}
      saveLabel={document ? t('Save changes') : t('Add document')}
      loadError={loadError}
      onClose={onClose}
      onSave={handleSave}
    >
      <div className="form-field">
        <label htmlFor="document-name">{t('Document')}</label>
        <input
          id="document-name"
          name="name"
          type="text"
          placeholder={t('e.g. Service agreement')}
          defaultValue={document?.name}
          required
          autoFocus
        />
      </div>

      <div className="form-field">
        <label htmlFor="document-client">{t('Client')}</label>
        <select id="document-client" value={clientId} onChange={(event) => setClientId(event.target.value)} required>
          <option value="" disabled>{t('Pick a client')}</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="form-row">
        <div className="form-field">
          <label htmlFor="document-category">{t('Category')}</label>
          <select id="document-category" name="category" defaultValue={document?.category ?? 'Form'}>
            {categories.map((category) => (
              <option value={category} key={category}>{t(category)}</option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="document-status">{t('Status')}</label>
          <select id="document-status" name="status" defaultValue={status ?? 'waiting'}>
            <option value="waiting">{t('Waiting on client')}</option>
            <option value="missing">{t('Missing')}</option>
            <option value="received">{t('Received')}</option>
          </select>
        </div>
      </div>

      <div className="form-field">
        <label htmlFor="document-expires">{t('Expires (optional)')}</label>
        <input id="document-expires" name="expires" type="date" defaultValue={document?.expires_on ?? ''} />
      </div>
    </FormModal>
  )
}

function Documents({ settings }: { settings: Settings }) {
  const [params] = useSearchParams()
  const [documents, setDocuments] = useState<ClientDocument[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingDocument, setEditingDocument] = useState<ClientDocument | null>(null) // null = adding
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'all'>('all')
  const [searchText, setSearchText] = useState(params.get('q') ?? '') // filled in when coming from the search page

  useEffect(() => {
    getData<ClientDocument[]>('/api/documents')
      .then(setDocuments)
      .catch(() => setLoadError(t('Could not load documents.')))
      .finally(() => setIsLoading(false))
  }, [])

  async function reload() {
    setDocuments(await getData<ClientDocument[]>('/api/documents'))
  }

  function openModal(document: ClientDocument | null) {
    setEditingDocument(document)
    setIsModalOpen(true)
  }

  async function handleDelete(document: ClientDocument) {
    if (!window.confirm(t('Delete {name} for {client}?', { name: document.name, client: document.client }))) return
    try {
      await sendData('DELETE', `/api/documents/${document.id}`)
      await reload()
    } catch {
      window.alert(t('Could not delete the document. Refresh the page and try again.'))
    }
  }

  const search = searchText.trim().toLowerCase()
  const visible = documents.filter(
    (doc) =>
      (statusFilter === 'all' || doc.status === statusFilter) &&
      [doc.name, doc.category, fromApi(doc.category), doc.client].some((text) => text.toLowerCase().includes(search)),
  )

  // each client once, in the order the API sends them
  const clientIds = [...new Set(visible.map((doc) => doc.client_id))]

  return (
    <div className="documents-page">

      <div className="page-header">
        <p className="page-description">
          {t("Paperwork for every client, and what's still missing.")}
          {!settings.uploads_on && ` ${t("File uploads aren't set up yet.")}`}
        </p>

        <button onClick={() => openModal(null)}>{t('+ Add Document')}</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {statusTabs.map((status) => (
            <button
              key={status}
              className={statusFilter === status ? 'status-tab active' : 'status-tab'}
              onClick={() => setStatusFilter(status)}
            >
              {t(status === 'all' ? 'All' : statusLabels[status])}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder={t('Search documents...')}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label={t('Search documents')}
        />
      </div>

      {isLoading && <p className="empty-state">{t('Loading documents...')}</p>}
      {loadError && <p className="empty-state">{loadError}</p>}
      {!isLoading && !loadError && visible.length === 0 && (
        <p className="empty-state">{t('No documents to show.')}</p>
      )}

      {clientIds.map((clientId) => {
        const clientDocs = visible.filter((doc) => doc.client_id === clientId)

        return (
          <section className="document-group" key={clientId}>
            <div className="document-group-header">
              <h3>{clientDocs[0].client}</h3>

              <span className="document-group-count">
                {t('{count} documents', { count: clientDocs.length })}
              </span>
            </div>

            <div className="table-card">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('Document')}</th>
                    <th>{t('File')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Requested / received')}</th>
                    <th>{t('Expires')}</th>
                    <th aria-label={t('Actions')}></th>
                  </tr>
                </thead>

                <tbody>
                  {clientDocs.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <div className="document-name">{doc.name}</div>
                        <div className="document-category">{fromApi(doc.category)}</div>
                      </td>

                      <td>
                        <FileCell document={doc} uploadsOn={settings.uploads_on} onChanged={reload} />
                      </td>

                      <td>
                        <span className={`status-badge status-${doc.status}`}>
                          {t(statusLabels[doc.status])}
                        </span>
                      </td>

                      <td>
                        {doc.received_on
                          ? t('Received {date}', { date: formatDate(doc.received_on) })
                          : doc.requested_on && t('Requested {date}', { date: formatDate(doc.requested_on) })}
                      </td>

                      <td>{doc.expires_on ? formatDate(doc.expires_on) : '—'}</td>

                      <td className="actions-cell">
                        <RowActions
                          name={doc.name}
                          onEdit={() => openModal(doc)}
                          onDelete={() => handleDelete(doc)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}

      {isModalOpen && (
        <DocumentModal
          document={editingDocument}
          onClose={() => setIsModalOpen(false)}
          onSaved={async () => {
            await reload()
            setIsModalOpen(false)
          }}
        />
      )}

    </div>
  )
}

export default Documents
