import { Fragment, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {BrowserRouter, Routes, Route, Link, useLocation, useNavigate, useSearchParams} from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
import Tasks from './pages/Tasks'
import FollowUps from './pages/FollowUps'
import News from './pages/News'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Contacts from './pages/Contacts'
import Documents from './pages/Documents'
import Activity from './pages/Activity'
import Settings from './pages/Settings'
import Search from './pages/Search'
import Login from './pages/Login'
import { apiFetch, getData, SIGNED_OUT } from './api'
import type { User } from './api'
import type { Settings as SettingsData } from './data/settings'
import './App.css'
import LanguagePicker from './components/LanguagePicker'
import { t, useLanguage } from './i18n'
import type { Text } from './i18n'


function TopBar() {
  const location = useLocation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const searched = location.pathname === '/search' ? params.get('q') ?? '' : ''

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = String(new FormData(event.currentTarget).get('q')).trim()
    if (text) navigate(`/search?q=${encodeURIComponent(text)}`)
  }

  const pageNames: Record<string, Text | 'Atlas'> = {
    '/': 'Dashboard',
    '/clients': 'Clients',
    '/tasks': 'Tasks',
    '/follow-ups': 'Follow-ups',
    '/news': 'News',
    '/projects': 'Projects',
    '/contacts': 'Contacts',
    '/documents': 'Documents',
    '/activity': 'Activity',
    '/settings': 'Settings',
    '/search': 'Search',
  }

  let pageName = pageNames[location.pathname] || 'Atlas'

  // /projects/3 isn't in the list above, but it's still part of Projects
  if (location.pathname.startsWith('/projects/')) {
    pageName = 'Projects'
  }

  return (
    <div className="top-bar">
      <h2>{pageName === 'Atlas' ? pageName : t(pageName)}</h2>

      {/* the key empties the box after leaving the search page */}
      <form className="search-bar" role="search" onSubmit={handleSearch} key={searched}>
        <span aria-hidden="true">🔍</span>
        <input
          name="q"
          type="text"
          placeholder={t('Search clients, contacts, tasks...')}
          aria-label={t('Search everything')}
          defaultValue={searched}
        />
        <button type="submit">{t('Search')}</button>
      </form>
    </div>
  )
}


// a list opened from the search page only shows that result.
// this starts the list over when it's opened from the menu again.
function ListPage({ children }: { children: ReactNode }) {
  const [params] = useSearchParams()
  return <Fragment key={params.get('q')}>{children}</Fragment>
}


type WorkspaceProps = {
  user: User
  onSignOut: () => void
  onUserChanged: () => Promise<void>
}

// everything you see after signing in
function Workspace({ user, onSignOut, onUserChanged }: WorkspaceProps) {
  const [settings, setSettings] = useState<SettingsData | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)

  useEffect(() => {
    getData<SettingsData>('/api/settings')
      .then(setSettings)
      .catch((err: Error) => setSettingsError(err.message))
  }, [])

  async function reloadSettings() {
    await onUserChanged()
    setSettings(await getData<SettingsData>('/api/settings'))
  }

  return (
    <BrowserRouter>
      <div className="app">

        <aside className="sidebar">
          <h1>Atlas</h1>

          <nav>
            <h4>{t('Main')}</h4>

            <Link to="/">{t('Dashboard')}</Link>
            <Link to="/clients">{t('Clients')}</Link>
            <Link to="/tasks">{t('Tasks')}</Link>
            <Link to="/follow-ups">{t('Follow-ups')}</Link>
            <Link to="/news">{t('News')}</Link>
            <h4>{t('Work')}</h4>

            <Link to="/projects">{t('Projects')}</Link>
            <Link to="/contacts">{t('Contacts')}</Link>
            <Link to="/documents">{t('Documents')}</Link>
            <h4>{t('Other')}</h4>

            <Link to="/activity">{t('Activity')}</Link>
            <Link to="/settings">{t('Settings')}</Link>
          </nav>

          <LanguagePicker />

          <div className="sidebar-user">
            <span>{user.name}</span>
            <button onClick={onSignOut}>{t('Sign out')}</button>
          </div>
        </aside>


        <main className="main-content">

          <TopBar />

          {!settings && <p className="empty-state">{settingsError ?? t('Loading...')}</p>}

          {settings && <Routes>
            <Route path="/" element={<Dashboard user={user} />} />
            <Route path="/clients" element={<ListPage><Clients /></ListPage>} />
            <Route path="/tasks" element={<ListPage><Tasks settings={settings} /></ListPage>} />
            <Route path="/follow-ups" element={<ListPage><FollowUps settings={settings} /></ListPage>} />
            <Route path="/news" element={<News />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:projectId" element={<ProjectDetail />} />
            <Route path="/contacts" element={<ListPage><Contacts /></ListPage>} />
            <Route path="/documents" element={<ListPage><Documents settings={settings} /></ListPage>} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/settings" element={<Settings user={user} settings={settings} onSaved={reloadSettings} />} />
            <Route path="/search" element={<Search />} />
            <Route path="*" element={<p className="empty-state">{t("This page doesn't exist.")}</p>} />
          </Routes>}

        </main>

      </div>
    </BrowserRouter>
  )
}

function App() {
  useLanguage()
  const [user, setUser] = useState<User | null>(null)
  const [isChecking, setIsChecking] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // asks the api who is signed in
  async function loadUser() {
    try {
      const response = await apiFetch('/api/auth/me')
      if (response.ok) setUser(await response.json())
      setError(response.ok || response.status === 401 ? null : t('Atlas is unavailable right now. Try again later.'))
    } catch {
      setError(t('Could not reach the server.'))
    }
    setIsChecking(false)
  }

  useEffect(() => {
    // apiFetch sends this event when a session has ended
    const showLogin = () => setUser(null)
    window.addEventListener(SIGNED_OUT, showLogin)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadUser()
    return () => window.removeEventListener(SIGNED_OUT, showLogin)
  }, [])

  async function signOut() {
    try {
      const response = await apiFetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error()
      setUser(null)
    } catch {
      window.alert(t('Could not sign out. Try again.'))
    }
  }

  if (isChecking) return null
  if (!user) return <Login error={error} onSignedIn={loadUser} />
  return <Workspace user={user} onSignOut={signOut} onUserChanged={loadUser} />
}

export default App