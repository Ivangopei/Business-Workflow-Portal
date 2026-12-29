import { t } from '../i18n'

type PagerProps = {
  page: number // the first page is 1
  pageCount: number
  onChange: (page: number) => void
}

// the first, the last and the ones around the current page. 0 = a gap.
function pageNumbers(page: number, pageCount: number): number[] {
  const numbers: number[] = []
  for (let number = 1; number <= pageCount; number++) {
    if (number === 1 || number === pageCount || Math.abs(number - page) <= 1) numbers.push(number)
    else if (numbers[numbers.length - 1] !== 0) numbers.push(0)
  }
  return numbers
}

function Pager({ page, pageCount, onChange }: PagerProps) {
  if (pageCount <= 1) return null

  return (
    <nav className="pager" aria-label={t('Pages')}>
      <button className="secondary-button" onClick={() => onChange(page - 1)} disabled={page === 1}>{t('Previous')}</button>
      {pageNumbers(page, pageCount).map((number, index) =>
        number === 0 ? <span key={`gap-${index}`}>…</span> : (
          <button
            key={number}
            className={number === page ? 'secondary-button active' : 'secondary-button'}
            onClick={() => onChange(number)}
            aria-label={t('Page {number}', { number })}
            aria-current={number === page ? 'page' : undefined}
          >
            {number}
          </button>
        ),
      )}
      <button className="secondary-button" onClick={() => onChange(page + 1)} disabled={page === pageCount}>{t('Next')}</button>
    </nav>
  )
}

export default Pager
