import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getData } from '../api'
import { t } from '../i18n'
import type { Text } from '../i18n'

type ResultType = 'client' | 'contact' | 'project' | 'task' | 'follow-up' | 'document'

// one row from GET /api/search
type Result = {
  type: ResultType
  id: number
  title: string
  context: string
  done: boolean
}

const groups: { type: ResultType; label: Text }[] = [
  { type: 'client', label: 'Clients' },
  { type: 'contact', label: 'Contacts' },
  { type: 'project', label: 'Projects' },
  { type: 'task', label: 'Tasks' },
  { type: 'follow-up', label: 'Follow-ups' },
  { type: 'document', label: 'Documents' },
]

// projects have their own page. the rest open their list, showing just that name.
function linkTo(result: Result): string {
  const query = `?q=${encodeURIComponent(result.title)}`
  if (result.type === 'project') return `/projects/${result.id}`
  if (result.type === 'follow-up') return `/follow-ups${query}${result.done ? '&done=1' : ''}`
  return `/${result.type}s${query}`
}

function Search() {
  const [params] = useSearchParams()
  const text = params.get('q') ?? ''
  const [results, setResults] = useState<Result[]>([])
  const [message, setMessage] = useState<Text | null>('Searching...')

  useEffect(() => {
    let isCurrent = true // a slow answer to an old search is ignored
    getData<Result[]>(`/api/search?q=${encodeURIComponent(text)}`)
      .then((rows) => {
        if (!isCurrent) return
        setResults(rows)
        setMessage(rows.length === 0 ? 'Nothing found. Try a shorter word.' : null)
      })
      .catch(() => isCurrent && setMessage('Could not search. Try again.'))
    return () => { isCurrent = false }
  }, [text])

  return (
    <div className="search-page">
      <div className="page-header">
        <p className="page-description">{t('Results for "{text}"', { text })}</p>
      </div>

      {message && <p className="empty-state">{t(message)}</p>}

      {!message && groups.map((group) => {
        const found = results.filter((result) => result.type === group.type)
        if (found.length === 0) return null

        return (
          <section key={group.type}>
            <h3>{t(group.label)}</h3>
            <div className="dashboard-card">
              {found.map((result) => (
                <Link className="search-result" to={linkTo(result)} key={result.id}>
                  <strong>{result.title}</strong>
                  <span>{result.context}{result.done && `, ${t('done')}`}</span>
                </Link>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export default Search
