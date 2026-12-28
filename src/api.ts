export type User = { name: string; email: string }

export const SIGNED_OUT = 'atlas-signed-out'

// use this instead of fetch, so an ended session goes back to the sign-in page
export async function apiFetch(url: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(url, options)
  if (response.status === 401) window.dispatchEvent(new Event(SIGNED_OUT))
  return response
}

// FastAPI sends errors as { "detail": "..." }. Use that message when there is one.
export async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json()
    if (typeof body.detail === 'string') return body.detail
  } catch {
    // the response had no JSON body
  }
  return `${fallback} (${response.status})`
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
