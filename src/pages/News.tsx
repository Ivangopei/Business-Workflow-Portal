import { useEffect, useRef, useState } from 'react'
import { apiFetch, errorMessage, getData, sendData } from '../api'
import AddToClientModal from '../components/AddToClientModal'
import Pager from '../components/Pager'
import { noFilters, pageSizes, savedFilters, saveFilters, sourceGroups, topicLabels } from '../data/news'
import type { Article, Filters, NewsData, NewsTopic, Source } from '../data/news'
import { guides, guideTopics } from '../data/newsGuides'
import { programLabels } from '../data/projects'
import type { Program } from '../data/projects'
import { formatDate, formatTime, toDateInput } from '../dates'
import { fromApi, t, useLanguage } from '../i18n'
import type { Text } from '../i18n'

type Client = { id: number; name: string; programs: string | null }
type View = 'all' | 'unread' | 'saved' | 'hidden' | 'guides'
type Marks = Pick<Article, 'is_read' | 'is_saved' | 'is_hidden'>

const views: { value: View; label: Text }[] = [
  { value: 'all', label: 'All news' },
  { value: 'unread', label: 'Unread' },
  { value: 'saved', label: 'Saved' },
  { value: 'hidden', label: 'Hidden' },
  { value: 'guides', label: 'Guides and tools' },
]

const periods: { days: number; label: Text }[] = [
  { days: 0, label: 'Any time' },
  { days: 7, label: 'Past week' },
  { days: 30, label: 'Past month' },
  { days: 90, label: 'Past 3 months' },
]

const allPrograms: Program[] = ['h2a', 'h2b', 'eb3']
const allTopics = Object.keys(topicLabels) as NewsTopic[]
const MAX_CLIENTS = 4 // names shown per article, the rest are counted
const LONG_SUMMARY = 320
const CHECK_EVERY = 60 * 1000 // the server decides which sources are really asked

function daysAgo(days: number): string {
  const day = new Date()
  day.setDate(day.getDate() - days)
  return toDateInput(day)
}

// every word has to be somewhere in the text, in any order
function hasWords(text: string, search: string): boolean {
  const lower = text.toLowerCase()
  return search.toLowerCase().split(/\s+/).every((word) => lower.includes(word))
}

function inView(article: Article, view: View): boolean {
  if (view === 'hidden') return article.is_hidden
  if (view === 'saved') return article.is_saved
  return !article.is_hidden && (view === 'all' || !article.is_read)
}

function lastChecked(sources: Source[]): string | null {
  const times = sources.flatMap((source) => source.checked_at ?? []).sort()
  if (times.length === 0) return null
  const newest = new Date(times[times.length - 1])
  return `${formatDate(toDateInput(newest))}, ${formatTime(newest)}`
}

function Summary({ text }: { text: string }) {
  const [isOpen, setIsOpen] = useState(false)
  const isLong = text.length > LONG_SUMMARY

  return (
    <p className="news-summary">
      <span lang="en">{isLong && !isOpen ? `${text.slice(0, LONG_SUMMARY).trimEnd()}...` : text}</span>
      {isLong && (
        <button className="news-action news-more" onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? t('Show less') : t('Show more')}
        </button>
      )}
    </p>
  )
}

function Guides({ program, search }: { program: Program | 'all'; search: string }) {
  const visible = guides.filter(
    (guide) =>
      (program === 'all' || guide.programs.includes(program)) &&
      hasWords(`${guide.title} ${guide.about} ${guide.source}`, search),
  )
  if (visible.length === 0) return <p className="empty-state">{t('No guides match these filters.')}</p>

  return guideTopics
    .filter((topic) => visible.some((guide) => guide.topic === topic.value))
    .map((topic) => (
      <section className="guide-group" key={topic.value}>
        <h3>{t(topic.label)}</h3>
        <div className="guide-grid">
          {visible.filter((guide) => guide.topic === topic.value).map((guide) => (
            <a className="guide-card" href={guide.url} target="_blank" rel="noreferrer" key={guide.url} lang="en">
              <strong>{guide.title}</strong>
              <span>{guide.about}</span>
              <span className="guide-source">{guide.source}</span>
            </a>
          ))}
        </div>
      </section>
    ))
}

function News() {
  const language = useLanguage()
  const [articles, setArticles] = useState<Article[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isChecking, setIsChecking] = useState(true)

  const [view, setView] = useState<View>('all')
  const [filters, setFilters] = useState<Filters>(savedFilters)
  const [searchText, setSearchText] = useState('')
  const [pickedPage, setPickedPage] = useState(1)
  const toolbar = useRef<HTMLDivElement>(null)
  const [clientArticle, setClientArticle] = useState<Article | null>(null) // the one in the popup

  const newestId = useRef(0)
  const isBusy = useRef(false) // one check at a time

  function show(data: NewsData) {
    // articles already on the page keep their marks, in case one is still being saved
    setArticles((rows) => {
      const old = new Map(rows.map((row) => [row.id, row]))
      return data.articles.map((row) => {
        const { is_read, is_saved, is_hidden } = old.get(row.id) ?? row
        return { ...row, is_read, is_saved, is_hidden }
      })
    })
    setSources(data.sources)
    setIsLoaded(true)
    setError(null)

    const newCount = data.articles.filter((row) => row.id > newestId.current).length
    if (newestId.current > 0 && newCount > 0) setNotice(t('New articles: {count}', { count: newCount }))
    newestId.current = Math.max(newestId.current, ...data.articles.map((row) => row.id))
  }

  async function check(how: 'button' | 'opened' | 'timer') {
    if (isBusy.current) return
    isBusy.current = true
    if (how !== 'timer') setIsChecking(true)
    try {
      const response = await apiFetch(`/api/news/refresh${how === 'button' ? '?now=true' : ''}`, { method: 'POST' })
      if (!response.ok) throw new Error(await errorMessage(response, 'Could not load'))
      const { checked, newest_id }: { checked: number; newest_id: number } = await response.json()
      if (checked > 0 || newest_id > newestId.current) show(await getData<NewsData>('/api/news'))
    } catch (err) {
      if (how !== 'timer') setError((err as Error).message) // the timer just tries again
    } finally {
      isBusy.current = false
      if (how !== 'timer') setIsChecking(false)
    }
  }

  useEffect(() => {
    // show what's already saved first, then look for more
    getData<NewsData>('/api/news').then(show).catch(() => {}).then(() => check('opened'))
    getData<Client[]>('/api/clients').then(setClients).catch(() => {}) // the news works without them

    // keep looking while the page is open and visible, and right away when coming back to it
    const checkIfVisible = () => { if (!document.hidden) check('timer') }
    const timer = setInterval(checkIfVisible, CHECK_EVERY)
    document.addEventListener('visibilitychange', checkIfVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkIfVisible)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function changeFilters(change: Partial<Filters>) {
    const next = { ...filters, ...change }
    setFilters(next)
    saveFilters(next)
    setPickedPage(1)
  }

  function clearFilters() {
    changeFilters({ ...noFilters, perPage: filters.perPage })
    setSearchText('')
  }

  // changes the page right away, and puts it back if saving fails
  async function mark(article: Article, change: Partial<Marks>) {
    const { is_read, is_saved, is_hidden } = { ...article, ...change }
    const marks: Marks = { is_read, is_saved, is_hidden }
    const replace = (values: Partial<Marks>) =>
      setArticles((rows) => rows.map((row) => (row.id === article.id ? { ...row, ...values } : row)))

    replace(marks)
    try {
      await sendData('PUT', `/api/news/${article.id}/marks`, marks)
    } catch (err) {
      replace({ is_read: article.is_read, is_saved: article.is_saved, is_hidden: article.is_hidden })
      setNotice((err as Error).message)
    }
  }

  async function markAllRead(ids: number[]) {
    try {
      await sendData('POST', '/api/news/read', { article_ids: ids })
      setArticles((rows) => rows.map((row) => (ids.includes(row.id) ? { ...row, is_read: true } : row)))
    } catch (err) {
      setNotice((err as Error).message)
    }
  }

  function toggleSource(key: string) {
    const skipped = filters.skippedSources
    changeFilters({ skippedSources: skipped.includes(key) ? skipped.filter((name) => name !== key) : [...skipped, key] })
  }

  // clicking "only" on a group unticks every other source
  function onlyGroup(group: Source['group']) {
    changeFilters({ skippedSources: sources.filter((source) => source.group !== group).map((source) => source.key) })
  }

  const sourceNames = Object.fromEntries(sources.map((source) => [source.key, source.name]))
  const since = filters.days ? daysAgo(filters.days) : ''
  const search = searchText.trim()

  // everything except the source ticks, so each source can show how many articles it has
  const matching = articles.filter(
    (article) =>
      inView(article, view) &&
      (filters.program === 'all' || article.programs.includes(filters.program)) &&
      (!filters.topic || article.topics.includes(filters.topic)) &&
      article.published_on >= since &&
      hasWords(`${article.title} ${article.summary ?? ''} ${article.publisher ?? ''} ${sourceNames[article.source] ?? ''}`, search),
  )
  const visible = matching.filter((article) => !filters.skippedSources.includes(article.source))
  if (filters.oldestFirst) visible.reverse()

  // the list can get shorter while someone is on the last page, e.g. after hiding an article
  const pageCount = Math.max(1, Math.ceil(visible.length / filters.perPage))
  const page = Math.min(pickedPage, pageCount)
  const firstShown = (page - 1) * filters.perPage
  const onPage = visible.slice(firstShown, firstShown + filters.perPage)

  function goToPage(number: number) {
    setPickedPage(number)
    toolbar.current?.scrollIntoView()
  }

  const unreadIds = visible.filter((article) => !article.is_read).map((article) => article.id)
  const isFiltered =
    search !== '' || filters.program !== 'all' || filters.topic !== '' || filters.days !== 0 || filters.skippedSources.length > 0
  const checkedAt = lastChecked(sources)

  // clients with a project in one of the article's programs
  function relevantClients(article: Article): string[] {
    return clients
      .filter((client) => article.programs.some((name) => (client.programs ?? '').split(', ').includes(name)))
      .map((client) => client.name)
  }

  function emptyText(): string {
    if (!isLoaded || (articles.length === 0 && isChecking)) return t('Loading news...')
    if (isFiltered) return t('No news matches these filters.')
    if (view === 'saved') return t('Nothing saved yet. Press Save on an article to keep it here.')
    if (view === 'unread') return t("You're all caught up.")
    return t('No news to show.')
  }

  return (
    <div className="news-page">

      <div className="page-header">
        <p className="page-description">
          {t('News and guides about your visa programs, from government sites, immigration lawyers and farm organizations.')}
        </p>

        <div className="news-check">
          {checkedAt && <span>{t('Last checked {time}', { time: checkedAt })}</span>}
          <button className="secondary-button" onClick={() => check('button')} disabled={isChecking}>
            {isChecking ? t('Checking...') : t('Check now')}
          </button>
        </div>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {views.map(({ value, label }) => {
            const count = value === 'guides' ? guides.length : articles.filter((article) => inView(article, value)).length
            return (
              <button
                key={value}
                className={view === value ? 'status-tab active' : 'status-tab'}
                onClick={() => { setView(value); setPickedPage(1) }}
              >
                {t(label)}
                {count > 0 && <span className="tab-count">{count}</span>}
              </button>
            )
          })}
        </div>

        <input
          type="text"
          placeholder={t('Search news...')}
          value={searchText}
          onChange={(event) => { setSearchText(event.target.value); setPickedPage(1) }}
          aria-label={t('Search news')}
        />
      </div>

      <div className="page-toolbar" ref={toolbar}>
        <div className="toolbar-filters news-toolbar">
          <select
            value={filters.program}
            onChange={(event) => changeFilters({ program: event.target.value as Filters['program'] })}
            aria-label={t('Program')}
          >
            <option value="all">{t('All programs')}</option>
            {allPrograms.map((name) => <option value={name} key={name}>{programLabels[name]}</option>)}
          </select>

          {view !== 'guides' && (
            <>
              <select
                value={filters.topic}
                onChange={(event) => changeFilters({ topic: event.target.value as Filters['topic'] })}
                aria-label={t('Topic')}
              >
                <option value="">{t('All topics')}</option>
                {allTopics.map((name) => <option value={name} key={name}>{t(topicLabels[name])}</option>)}
              </select>

              <select
                value={filters.days}
                onChange={(event) => changeFilters({ days: Number(event.target.value) })}
                aria-label={t('Date')}
              >
                {periods.map(({ days, label }) => <option value={days} key={days}>{t(label)}</option>)}
              </select>

              <select
                value={filters.oldestFirst ? 'oldest' : 'newest'}
                onChange={(event) => changeFilters({ oldestFirst: event.target.value === 'oldest' })}
                aria-label={t('Order')}
              >
                <option value="newest">{t('Newest first')}</option>
                <option value="oldest">{t('Oldest first')}</option>
              </select>
            </>
          )}

          {isFiltered && <button className="news-action" onClick={clearFilters}>{t('Clear filters')}</button>}
        </div>

        {view !== 'guides' && unreadIds.length > 0 && (
          <button className="news-action" onClick={() => markAllRead(unreadIds)}>{t('Mark these as read')}</button>
        )}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && (
        <p className="news-notice" role="status">
          {notice} <button className="news-action" onClick={() => setNotice(null)}>{t('Close')}</button>
        </p>
      )}

      {view === 'guides' ? <Guides program={filters.program} search={search} /> : (
        <div className="news-columns">
          <details className="news-sources" open={window.innerWidth > 1000}>
            <summary>{t('Sources')}</summary>

            {sourceGroups.map((group) => (
              <fieldset key={group.value}>
                <legend>
                  {t(group.label)}
                  <button
                    className="news-action"
                    onClick={() => onlyGroup(group.value)}
                    aria-label={`${t('Only these')}: ${t(group.label)}`}
                  >
                    {t('Only these')}
                  </button>
                </legend>

                {sources.filter((source) => source.group === group.value).map((source) => (
                  <div className="news-source" key={source.key}>
                    <label className="checkbox-option">
                      <input
                        type="checkbox"
                        checked={!filters.skippedSources.includes(source.key)}
                        onChange={() => toggleSource(source.key)}
                      />
                      <span>{source.name}</span>
                      <span className="tab-count">{matching.filter((article) => article.source === source.key).length}</span>
                    </label>
                    {!source.worked && (
                      <span className="news-source-down">
                        {t("Couldn't be reached.")}{' '}
                        <a className="read-link" href={source.url} target="_blank" rel="noreferrer">{t('Open the site')}</a>
                      </span>
                    )}
                  </div>
                ))}
              </fieldset>
            ))}

            {filters.skippedSources.length > 0 && (
              <button className="news-action" onClick={() => changeFilters({ skippedSources: [] })}>{t('Show all sources')}</button>
            )}
          </details>

          <div className="news-list">
            {visible.length === 0 && !error && <p className="empty-state">{emptyText()}</p>}

            {onPage.map((article) => {
              const names = relevantClients(article)

              return (
                <article className={article.is_read ? 'news-card is-read' : 'news-card'} key={article.id}>
                  <div className="news-meta">
                    {!article.is_read && <span className="news-dot" title={t('Unread')} />}
                    {article.programs.map((name) => (
                      <span className={`program-tag program-${name}`} key={name}>{programLabels[name]}</span>
                    ))}
                    <strong>{sourceNames[article.source]}</strong>
                    {article.publisher && <span>{fromApi(article.publisher)}</span>}
                    {article.type && <span>{fromApi(article.type)}</span>}
                    <span>{formatDate(article.published_on)}</span>
                  </div>

                  {/* articles stay in english, the language they're written in */}
                  <h3 className="news-title" lang="en">
                    <a href={article.url} target="_blank" rel="noreferrer" onClick={() => mark(article, { is_read: true })}>
                      {article.title}
                    </a>
                  </h3>
                  {article.summary && <Summary text={article.summary} />}

                  {(names.length > 0 || article.topics.length > 0) && (
                    <div className="news-relevant">
                      {article.topics.map((name) => (
                        <button className="topic-chip" key={name} onClick={() => changeFilters({ topic: name })}>
                          {t(topicLabels[name])}
                        </button>
                      ))}
                      {names.length > 0 && <span className="news-relevant-label">{t('Clients in this program')}</span>}
                      {names.slice(0, MAX_CLIENTS).map((name) => (
                        <span className="client-chip" key={name}>{name}</span>
                      ))}
                      {names.length > MAX_CLIENTS && (
                        <span className="news-relevant-label">{t('and {count} more', { count: names.length - MAX_CLIENTS })}</span>
                      )}
                    </div>
                  )}

                  <div className="news-footer">
                    <div className="news-actions">
                      <button className="news-action" onClick={() => mark(article, { is_saved: !article.is_saved })} aria-pressed={article.is_saved}>
                        {article.is_saved ? t('★ Saved') : t('☆ Save')}
                      </button>
                      <button className="news-action" onClick={() => mark(article, { is_read: !article.is_read })}>
                        {article.is_read ? t('Mark as unread') : t('Mark as read')}
                      </button>
                      <button className="news-action" onClick={() => setClientArticle(article)}>{t('Add to client')}</button>
                      <a
                        className="news-action"
                        href={`mailto:?subject=${encodeURIComponent(article.title)}&body=${encodeURIComponent(article.url)}`}
                      >
                        {t('Email it')}
                      </a>
                      <button className="news-action" onClick={() => mark(article, { is_hidden: !article.is_hidden })}>
                        {article.is_hidden ? t('Show again') : t('Hide')}
                      </button>
                    </div>

                    <a
                      className="read-link"
                      href={article.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => mark(article, { is_read: true })}
                    >
                      {language === 'en' ? t('Read article') : t('Read article (in English)')}
                    </a>
                  </div>
                </article>
              )
            })}

            {visible.length > 0 && (
              <div className="news-pages">
                <span>
                  {t('{from}-{to} of {total}', { from: firstShown + 1, to: firstShown + onPage.length, total: visible.length })}
                </span>
                <Pager page={page} pageCount={pageCount} onChange={goToPage} />
                <label>
                  {t('Articles per page')}
                  <select value={filters.perPage} onChange={(event) => changeFilters({ perPage: Number(event.target.value) })}>
                    {pageSizes.map((size) => <option value={size} key={size}>{size}</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {clientArticle && (
        <AddToClientModal
          article={clientArticle}
          clients={clients}
          onClose={() => setClientArticle(null)}
          onSaved={(name) => {
            setClientArticle(null)
            setNotice(t('Added to {name}.', { name }))
          }}
        />
      )}

    </div>
  )
}

export default News
