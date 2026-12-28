import { useState } from 'react'
import { sendData } from '../api'
import type { Article } from '../data/news'
import { t } from '../i18n'
import FormModal from './FormModal'

type AddToClientModalProps = {
  article: Article
  clients: { id: number; name: string }[]
  onClose: () => void
  onSaved: (clientName: string) => void
}

// puts an article in a client's history, and makes a task for it if asked
function AddToClientModal({ article, clients, onClose, onSaved }: AddToClientModalProps) {
  const [clientId, setClientId] = useState('')
  const [withTask, setWithTask] = useState(false)
  const [noteSaved, setNoteSaved] = useState(false)

  async function handleSave(form: FormData) {
    // if only the task failed, trying again shouldn't write the note twice
    if (!noteSaved) {
      await sendData('POST', '/api/activity/notes', {
        client_id: Number(clientId),
        text: String(form.get('text')).trim(),
      })
      setNoteSaved(true)
    }
    if (withTask) {
      await sendData('POST', '/api/tasks', {
        client_id: Number(clientId),
        title: String(form.get('title')).trim(),
        status: 'todo',
        priority: 'medium',
        due_date: String(form.get('due')) || null,
      })
    }
    onSaved(clients.find((client) => client.id === Number(clientId))?.name ?? '')
  }

  return (
    <FormModal title={t('Add to client')} saveLabel={t('Add to client')} loadError={null} onClose={onClose} onSave={handleSave}>
      <div className="form-field">
        <label htmlFor="news-client">{t('Client')}</label>
        <select
          id="news-client"
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          disabled={noteSaved}
          required
        >
          <option value="" disabled>{t('Pick a client')}</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="form-field">
        <label htmlFor="news-note">{t('Note')}</label>
        <textarea
          id="news-note"
          name="text"
          rows={5}
          maxLength={2000}
          defaultValue={`${article.title}\n${article.url}`.slice(0, 2000)}
          readOnly={noteSaved}
          required
        />
        <p className="news-note">{t("It's saved in the client's activity history.")}</p>
      </div>

      <label className="checkbox-option">
        <input type="checkbox" checked={withTask} onChange={(event) => setWithTask(event.target.checked)} />
        {t('Also make a task')}
      </label>

      {withTask && (
        <>
          <div className="form-field">
            <label htmlFor="news-task">{t('Task')}</label>
            <input id="news-task" name="title" type="text" defaultValue={article.title} required />
          </div>
          <div className="form-field">
            <label htmlFor="news-due">{t('Due date')}</label>
            <input id="news-due" name="due" type="date" />
          </div>
        </>
      )}
    </FormModal>
  )
}

export default AddToClientModal
