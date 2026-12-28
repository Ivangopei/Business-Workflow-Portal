import { t } from '../i18n'

type RowActionsProps = {
  name: string // read out by screen readers, e.g. "Edit Service agreement"
  onEdit: () => void
  onDelete: () => void
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

// the edit and delete icons at the end of a row
function RowActions({ name, onEdit, onDelete }: RowActionsProps) {
  return (
    <>
      <button className="icon-button" onClick={onEdit} aria-label={t('Edit {name}', { name: name })} title={t('Edit')}>
        <svg {...iconProps}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      <button className="icon-button icon-button-danger" onClick={onDelete} aria-label={t('Delete {name}', { name: name })} title={t('Delete')}>
        <svg {...iconProps}>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M19 6l-1 14H6L5 6" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      </button>
    </>
  )
}

export default RowActions
