import { useEffect, useState } from 'react'
import {BrowserRouter, Routes, Route, Link, useLocation} from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
import Tasks from './pages/Tasks'
import FollowUps from './pages/FollowUps'
import News from './pages/News'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import { initialProjects } from './data/projects'
import type { Project } from './data/projects'
import Contacts from './pages/Contacts'
import Documents from './pages/Documents'
import Activity from './pages/Activity'
import Settings from './pages/Settings'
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
    '/news': 'News',
    '/projects': 'Projects',
    '/contacts': 'Contacts',
    '/activity': 'Activity',
    '/settings': 'Settings',
  }

  let pageName = pageNames[location.pathname] || 'Atlas'

  // /projects/3 isn't in the list above, but it's still part of Projects
  if (location.pathname.startsWith('/projects/')) {
    pageName = 'Projects'
  }

  return (
    <div className="top-bar">
      <h2>{pageName}</h2>

      <div className="search-bar">
        <span>🔍</span>

        <input
          type="text"
          placeholder="Search clients, contacts, tasks..."
        />

        <button>Search</button>
      </div>
    </div>
  )
}


type WorkspaceProps = {
  user: User
  onSignOut: () => void
}

// everything you see after signing in
function Workspace({ user, onSignOut }: WorkspaceProps) {
  // Projects live here, above the routes, so the Projects page and the
  // project detail page share the same list (and new projects survive navigating).
  const [projects, setProjects] = useState<Project[]>(initialProjects)

  function handleAddProject(newProject: Project) {
    setProjects([...projects, newProject])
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

          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/follow-ups" element={<FollowUps />} />
            <Route path="/news" element={<News />} />
            <Route path="/projects" element={<Projects projects={projects} onAddProject={handleAddProject} />} />
            <Route path="/projects/:projectId" element={<ProjectDetail projects={projects} />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/documents" element={<Documents />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/settings" element={<Settings />} />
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