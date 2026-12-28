import { fromApi, t } from './i18n'
import type { Text } from './i18n'

export type User = { name: string; email: string }

export const SIGNED_OUT = 'atlas-signed-out'

// use this instead of fetch, so an ended session goes back to the sign-in page
export async function apiFetch(url: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(url, options)
  if (response.status === 401) window.dispatchEvent(new Event(SIGNED_OUT))
  return response
}

// FastAPI sends errors as { "detail": "..." }. Use that message when there is one.
export async function errorMessage(response: Response, fallback: Text): Promise<string> {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return fromApi(body.detail)
  } catch {
    // the response had no JSON body
  }
  return `${t(fallback)} (${response.status})`
}

// sends a file straight to the private bucket, then asks the api to check it
export async function uploadFile(documentId: number, file: File) {
  if (file.size > 25 * 1024 * 1024) throw new Error(t('That file is too big. The limit is 25 MB.'))

  const url = `/api/documents/${documentId}/file`
  const headers = { 'Content-Type': 'application/json' }
  const start = await apiFetch(`${url}/start`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ file_name: file.name }),
  })
  if (!start.ok) throw new Error(await errorMessage(start, 'Could not upload'))
  const upload: { upload_id: string; url: string; fields: Record<string, string> } = await start.json()

  const form = new FormData()
  Object.entries(upload.fields).forEach(([name, value]) => form.append(name, value))
  form.append('file', file) // has to come last
  const sent = await fetch(upload.url, { method: 'POST', body: form }).catch(() => null)
  if (!sent?.ok) throw new Error(t('Could not send the file. Try again.'))

  await sendData('POST', `${url}/finish`, { file_name: file.name, upload_id: upload.upload_id })
}

export async function getData<T>(url: string): Promise<T> {
  const response = await apiFetch(url)
  if (!response.ok) throw new Error(await errorMessage(response, 'Could not load'))
  return response.json()
}

export async function sendData(method: 'POST' | 'PUT' | 'DELETE', url: string, data?: unknown) {
  const response = await apiFetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  })
  if (!response.ok) throw new Error(await errorMessage(response, 'Could not save'))
}
