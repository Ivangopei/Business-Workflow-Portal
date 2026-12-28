import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getData, sendData } from '../api'
import FormModal from '../components/FormModal'
import RowActions from '../components/RowActions'
import { programLabels, projectStatusLabels } from '../data/projects'
import type { Project } from '../data/projects'
import { t } from '../i18n'

type ClientOption = { id: number; name: string }

type ProjectModalProps = {
  project: Project | null // null = adding a new project
  onClose: () => void
  onSaved: () => Promise<void>
}

function ProjectModal({ project, onClose, onSaved }: ProjectModalProps) {
  const [clients, setClients] = useState<ClientOption[]>([])
  const [clientId, setClientId] = useState(project ? String(project.client_id) : '')
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    getData<ClientOption[]>('/api/clients')
      .then(setClients)
      .catch(() => setLoadError(t('Could not load clients.')))
  }, [])

  async function handleSave(form: FormData) {
    const data = {
      client_id: Number(clientId),
      name: String(form.get('name')).trim(),
      program: form.get('program'),
      status: form.get('status'),
    }
    if (project) await sendData('PUT', `/api/projects/${project.id}`, data)
    else await sendData('POST', '/api/projects', data)
    await onSaved()
  }

  return (
    <FormModal
      title={project ? t('Edit project') : t('New project')}
      saveLabel={project ? t('Save changes') : t('Create project')}
      loadError={loadError}
      onClose={onClose}
      onSave={handleSave}
    >
      <div className="form-field">
        <label htmlFor="project-name">{t('Project name')}</label>
        <input
          id="project-name"
          name="name"
          type="text"
          placeholder={t('e.g. ABC Manufacturing H-2B 2027')}
          defaultValue={project?.name}
          required
          autoFocus
        />
      </div>

      <div className="form-field">
        <label htmlFor="project-client">{t('Client')}</label>
        <select id="project-client" value={clientId} onChange={(event) => setClientId(event.target.value)} required>
          <option value="" disabled>{t('Pick a client')}</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      <div className="form-row">
        <div className="form-field">
          <label htmlFor="project-program">{t('Program')}</label>
          <select id="project-program" name="program" defaultValue={project?.program ?? 'h2b'}>
            <option value="h2a">H-2A</option>
            <option value="h2b">H-2B</option>
            <option value="eb3">EB-3</option>
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="project-status">{t('Status')}</label>
          <select id="project-status" name="status" defaultValue={project?.status ?? 'active'}>
            <option value="active">{t('Active')}</option>
            <option value="on-hold">{t('On hold')}</option>
            <option value="completed">{t('Completed')}</option>
          </select>
        </div>
      </div>
    </FormModal>
  )
}

function Projects() {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<Project | null>(null) // null = adding

  useEffect(() => {
    getData<Project[]>('/api/projects')
      .then(setProjects)
      .catch(() => setLoadError(t('Could not load projects.')))
      .finally(() => setIsLoading(false))
  }, [])

  async function reload() {
    setProjects(await getData<Project[]>('/api/projects'))
  }

  function openModal(project: Project | null) {
    setEditingProject(project)
    setIsModalOpen(true)
  }

  async function handleDelete(project: Project) {
    if (!window.confirm(t('Delete {name}? Its tasks stay with {client}.', { name: project.name, client: project.client }))) return
    try {
      await sendData('DELETE', `/api/projects/${project.id}`)
      await reload()
    } catch {
      window.alert(t('Could not delete the project. Refresh the page and try again.'))
    }
  }

  return (
    <div className="projects-page">

      <div className="page-header">
        <p className="page-description">
          {t('Manage ongoing work and projects.')}
        </p>

        <button onClick={() => openModal(null)}>{t('+ New Project')}</button>
      </div>

      {isLoading && <p className="empty-state">{t('Loading projects...')}</p>}
      {loadError && <p className="empty-state">{loadError}</p>}
      {!isLoading && !loadError && projects.length === 0 && (
        <p className="empty-state">{t('No projects yet.')}</p>
      )}

      <div className="projects-grid">
        {projects.map((project) => (
          <div className="project-card" key={project.id}>

            <div className="project-card-header">
              <div>
                <h3>{project.name}</h3>
                <p>
                  {project.client}{' '}
                  <span className={`program-tag program-${project.program}`}>
                    {programLabels[project.program]}
                  </span>
                </p>
              </div>

              <span className={`project-status project-status-${project.status}`}>
                {t(projectStatusLabels[project.status])}
              </span>
            </div>

            <div className="project-stats">
              <div>
                <span className="project-stat-number">{project.total_tasks}</span>
                <span className="project-stat-label">{t('Tasks')}</span>
              </div>

              <div>
                <span className="project-stat-number">{project.completed}</span>
                <span className="project-stat-label">{t('Completed')}</span>
              </div>

              <div>
                <span className="project-stat-number">{project.waiting}</span>
                <span className="project-stat-label">{t('Waiting')}</span>
              </div>
            </div>

            <div className="project-progress">
              <div className="project-progress-header">
                <span>{t('Progress')}</span>
                <span>{project.progress}%</span>
              </div>

              <div className="progress-bar">
                <div className="progress-bar-fill" style={{ width: `${project.progress}%` }} />
              </div>
            </div>

            <div className="project-card-footer">
              <div>
                <RowActions
                  name={project.name}
                  onEdit={() => openModal(project)}
                  onDelete={() => handleDelete(project)}
                />
              </div>

              <Link className="view-project-button" to={`/projects/${project.id}`}>
                {t('View Project')}
              </Link>
            </div>

          </div>
        ))}
      </div>

      {isModalOpen && (
        <ProjectModal
          project={editingProject}
          onClose={() => setIsModalOpen(false)}
          onSaved={async () => {
            await reload()
            setIsModalOpen(false)
          }}
        />
      )}

    </div>
  )
}

export default Projects
