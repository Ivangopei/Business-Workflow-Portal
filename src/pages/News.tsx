import { useEffect, useState } from 'react'
import { getData } from '../api'
import { programLabels } from '../data/projects'
import type { Program } from '../data/projects'
import { formatDate } from '../dates'
import { fromApi, t, useLanguage } from '../i18n'

// one row from GET /api/news
type Article = {
  id: string
  title: string
  summary: string | null
  type: string
  source: string
  published_on: string
  url: string
  programs: Program[]
}

type Client = { id: number; name: string; programs: string | null }

const allPrograms: Program[] = ['h2a', 'h2b', 'eb3']
const MAX_CLIENTS = 4 // names shown per article, the rest are counted

function shorten(text: string): string {
  return text.length > 320 ? `${text.slice(0, 320).trimEnd()}...` : text
}

function News() {
  const language = useLanguage()
  const [articles, setArticles] = useState<Article[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [message, setMessage] = useState<string | null>(t('Loading news...'))
  const [program, setProgram] = useState<Program | 'all'>('all')
  const [searchText, setSearchText] = useState('')

  useEffect(() => {
    getData<Article[]>('/api/news')
      .then((rows) => {
        setArticles(rows)
        setMessage(null)
      })
      .catch((err: Error) => setMessage(err.message))
    getData<Client[]>('/api/clients').then(setClients).catch(() => {}) // the news works without them
  }, [])

  const search = searchText.trim().toLowerCase()
  const visible = articles.filter(
    (article) =>
      (program === 'all' || article.programs.includes(program)) &&
      `${article.title} ${article.summary ?? ''} ${article.source}`.toLowerCase().includes(search),
  )

  // clients with a project in one of the article's programs
  function relevantClients(article: Article): string[] {
    return clients
      .filter((client) => article.programs.some((name) => (client.programs ?? '').split(', ').includes(name)))
      .map((client) => client.name)
  }

  return (
    <div className="news-page">

      <div className="page-header">
        <p className="page-description">
          {t('Official rules and notices from the past year that mention your visa programs, from the Federal Register.')}
        </p>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {(['all', ...allPrograms] as const).map((value) => (
            <button
              key={value}
              className={program === value ? 'status-tab active' : 'status-tab'}
              onClick={() => setProgram(value)}
            >
              {value === 'all' ? t('All') : programLabels[value]}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder={t('Search news...')}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          aria-label={t('Search news')}
        />
      </div>

      {message && <p className="empty-state">{message}</p>}
      {!message && visible.length === 0 && <p className="empty-state">{t('No news to show.')}</p>}

      <div className="news-list">
        {visible.map((article) => {
          const names = relevantClients(article)

          return (
            <article className="news-card" key={article.id}>
              <div className="news-meta">
                {article.programs.map((name) => (
                  <span className={`program-tag program-${name}`} key={name}>{programLabels[name]}</span>
                ))}
                <span>{fromApi(article.type)}</span>
                <span>{fromApi(article.source)}</span>
                <span>{formatDate(article.published_on)}</span>
              </div>

              {/* articles stay in english, the language they're official in */}
              <div lang="en">
                <h3 className="news-title">{article.title}</h3>
                {article.summary && <p className="news-summary">{shorten(article.summary)}</p>}
              </div>

              <div className="news-footer">
                <div className="news-relevant">
                  {names.length > 0 && <span className="news-relevant-label">{t('Clients in this program')}</span>}
                  {names.slice(0, MAX_CLIENTS).map((name) => (
                    <span className="client-chip" key={name}>{name}</span>
                  ))}
                  {names.length > MAX_CLIENTS && (
                    <span className="news-relevant-label">{t('and {count} more', { count: names.length - MAX_CLIENTS })}</span>
                  )}
                </div>

                <a className="read-link" href={article.url} target="_blank" rel="noreferrer">{language === 'en' ? t('Read article') : t('Read article (in English)')}</a>
              </div>
            </article>
          )
        })}
      </div>

    </div>
  )
}

export default News
