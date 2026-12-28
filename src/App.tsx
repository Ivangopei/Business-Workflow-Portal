import { useEffect, useState } from 'react'
import {BrowserRouter, Routes, Route, Link, useLocation} from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
import Tasks from './pages/Tasks'
import FollowUps from './pages/FollowUps'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Contacts from './pages/Contacts'
import Documents from './pages/Documents'
import Login from './pages/Login'
import { apiFetch, SIGNED_OUT } from './api'
import type { User } from './api'
import './App.css'


function TopBar() {
  const location = useLocation()

  const pageNames: Record<string, string> = {
    '/': 'Dashboard',
    '/clients': 'Clients',
    '/tasks': 'Tasks',
    '/follow-ups': 'Follow-ups',
    '/projects': 'Projects',
    '/contacts': 'Contacts',
    '/documents': 'Documents',
  }

  let pageName = pageNames[location.pathname] || 'Atlas'

  // /projects/3 isn't in the list above, but it's still part of Projects
  if (location.pathname.startsWith('/projects/')) {
    pageName = 'Projects'
  }

  return (
    <div className="top-bar">
      <h2>{pageName}</h2>
    </div>
  )
}


type WorkspaceProps = {
  user: User
  onSignOut: () => void
}

// everything you see after signing in
function Workspace({ user, onSignOut }: WorkspaceProps) {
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
            <h4>Work</h4>

            <Link to="/projects">Projects</Link>
            <Link to="/contacts">Contacts</Link>
            <Link to="/documents">Documents</Link>
          </nav>

          <div className="sidebar-user">
            <span>{user.name}</span>
            <button onClick={onSignOut}>Sign out</button>
          </div>
        </aside>


        <main className="main-content">

          <TopBar />

          <Routes>
            <Route path="/" element={<Dashboard user={user} />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/follow-ups" element={<FollowUps />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:projectId" element={<ProjectDetail />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/documents" element={<Documents />} />
          </Routes>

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
  return <Workspace user={user} onSignOut={signOut} />
}

export default App