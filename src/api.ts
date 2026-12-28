export type User = { name: string; email: string }

export const SIGNED_OUT = 'atlas-signed-out'

// use this instead of fetch, so an ended session goes back to the sign-in page
export async function apiFetch(url: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(url, options)
  if (response.status === 401) window.dispatchEvent(new Event(SIGNED_OUT))
  return response
}
