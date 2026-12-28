import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { t } from '../i18n'

type FormModalProps = {
  title: string
  saveLabel: string
  loadError: string | null // e.g. the dropdown options didn't load
  onClose: () => void
  onSave: (form: FormData) => Promise<void>
  children: ReactNode // the form fields
}

// the popup around every add / edit form. shows the error if saving fails.
function FormModal({ title, saveLabel, loadError, onClose, onSave, children }: FormModalProps) {
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    setIsSaving(true)
    setSaveError(null)
    try {
      await onSave(form)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('Could not save'))
      setIsSaving(false)
    }
  }

  const error = saveError ?? loadError

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <h3 id="modal-title">{title}</h3>
          <button className="modal-close" onClick={onClose} aria-label={t('Close')}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">{children}</div>

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>{t('Cancel')}</button>
            <button type="submit" disabled={isSaving}>{isSaving ? t('Saving...') : saveLabel}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default FormModal
