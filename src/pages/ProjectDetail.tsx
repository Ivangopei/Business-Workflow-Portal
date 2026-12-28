import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiFetch } from '../api'
import { formatDate } from '../dates'
import type { ProjectWithTasks } from '../data/projects'
import { programLabels, projectStatusLabels } from '../data/projects'

const taskStatusLabels = {
  todo: 'To do',
  'in-progress': 'In progress',
  waiting: 'Waiting on',
  done: 'Done',
}

const priorityLabels = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

function ProjectDetail() {
  // For the URL /projects/3, projectId is the string "3"
  const { projectId } = useParams()
  const [project, setProject] = useState<ProjectWithTasks | null>(null)
  const [message, setMessage] = useState('Loading project...')

  useEffect(() => {
    apiFetch(`/api/projects/${projectId}`)
      .then(async (response) => {
        if (response.ok) setProject(await response.json())
        else if (response.status === 404 || response.status === 422) setMessage("This project doesn't exist.")
        else setMessage('Could not load this project.')
      })
      .catch(() => setMessage('Could not load this project.'))
  }, [projectId])

  if (!project) {
    return (
      <div className="project-detail-page">
        <Link className="back-link" to="/projects">← All projects</Link>
        <p className="page-description">{message}</p>
      </div>
    )
  }

  return (
    <div className="project-detail-page">

      <Link className="back-link" to="/projects">← All projects</Link>

      <div className="project-detail-header">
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
          {projectStatusLabels[project.status]}
        </span>
      </div>

      <div className="project-stats project-detail-stats">
        <div>
          <span className="project-stat-number">{project.total_tasks}</span>
          <span className="project-stat-label">Tasks</span>
        </div>
        <div>
          <span className="project-stat-number">{project.completed}</span>
          <span className="project-stat-label">Completed</span>
        </div>
        <div>
          <span className="project-stat-number">{project.waiting}</span>
          <span className="project-stat-label">Waiting</span>
        </div>
        <div>
          <span className="project-stat-number">{project.progress}%</span>
          <span className="project-stat-label">Progress</span>
        </div>
      </div>

      <h3 className="project-section-title">Tasks</h3>

      {project.tasks.length === 0 ? (
        <p className="empty-state">No tasks in this project yet.</p>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Due</th>
              </tr>
            </thead>

            <tbody>
              {project.tasks.map((task) => (
                <tr key={task.id} className={task.status === 'done' ? 'task-done' : ''}>
                  <td>
                    <div className="task-title">{task.title}</div>
                  </td>

                  <td>
                    <span className={`status-badge status-${task.status}`}>
                      {taskStatusLabels[task.status]}
                    </span>
                    {task.waiting_on && (
                      <div className="waiting-on">{task.waiting_on}</div>
                    )}
                  </td>

                  <td>
                    <span className={`priority priority-${task.priority}`}>
                      {priorityLabels[task.priority]}
                    </span>
                  </td>

                  <td className={task.overdue ? 'due-overdue' : ''}>
                    {task.overdue && 'Overdue, '}
                    {task.due_date ? formatDate(task.due_date) : 'No due date'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </div>
  )
}

export default ProjectDetail
