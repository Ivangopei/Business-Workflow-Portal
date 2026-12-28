import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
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

  const pageNames: Record<string, string> = {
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
      <h2>{pageName}</h2>

      {/* the key empties the box after leaving the search page */}
      <form className="search-bar" role="search" onSubmit={handleSearch} key={searched}>
        <span aria-hidden="true">🔍</span>
        <input
          name="q"
          type="text"
          placeholder="Search clients, contacts, tasks..."
          aria-label="Search everything"
          defaultValue={searched}
        />
        <button type="submit">Search</button>
      </form>
    </div>
  )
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
            <h4>Main</h4>

            <Link to="/">Dashboard</Link>
            <Link to="/clients">Clients</Link>
            <Link to="/tasks">Tasks</Link>
            <Link to="/follow-ups">Follow-ups</Link>
            <Link to="/news">News</Link>
            <h4>Work</h4>

            <Link to="/projects">Projects</Link>
            <Link to="/contacts">Contacts</Link>
            <Link to="/documents">Documents</Link>
            <h4>Other</h4>

            <Link to="/activity">Activity</Link>
            <Link to="/settings">Settings</Link>
          </nav>

          <div className="sidebar-user">
            <span>{user.name}</span>
            <button onClick={onSignOut}>Sign out</button>
          </div>
        </aside>


        <main className="main-content">

          <TopBar />

          {!settings && <p className="empty-state">{settingsError ?? 'Loading...'}</p>}

          {settings && <Routes>
            <Route path="/" element={<Dashboard user={user} />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/tasks" element={<Tasks settings={settings} />} />
            <Route path="/follow-ups" element={<FollowUps settings={settings} />} />
            <Route path="/news" element={<News />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:projectId" element={<ProjectDetail />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/documents" element={<Documents settings={settings} />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/settings" element={<Settings user={user} settings={settings} onSaved={reloadSettings} />} />
            <Route path="/search" element={<Search />} />
            <Route path="*" element={<p className="empty-state">This page doesn't exist.</p>} />
          </Routes>}

        </main>

      </div>
    </BrowserRouter>
  )
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [isChecking, setIsChecking] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // asks the api who is signed in
  async function loadUser() {
    try {
      const response = await apiFetch('/api/auth/me')
      if (response.ok) setUser(await response.json())
      setError(response.ok || response.status === 401 ? null : 'Atlas is unavailable right now. Try again later.')
    } catch {
      setError('Could not reach the server.')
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
      window.alert('Could not sign out. Try again.')
    }
  }

  if (isChecking) return null
  if (!user) return <Login error={error} onSignedIn={loadUser} />
  return <Workspace user={user} onSignOut={signOut} onUserChanged={loadUser} />
}

export default App