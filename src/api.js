// The API is always on the same address as the app: in development Vite forwards /api to the
// backend (see vite.config.js), and in production the backend serves the app itself.
// Being on one address is what lets the browser send the login cookie.
const API_URL = '/api'

// Called when the server says the session is no longer valid.
let onSessionEnd = () => {}
export const setSessionEndHandler = (handler) => {
  onSessionEnd = handler
}

// fetch() only rejects on network errors, so HTTP errors are turned into exceptions here.
async function request(path, { method = 'GET', data } = {}) {
  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      credentials: 'same-origin', // send and receive the session cookie
      headers: data && { 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    })
  } catch {
    throw new Error('Cannot reach the server. Is the backend running?')
  }

  const body = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) onSessionEnd()
    // A missing or sleeping backend can return a page that is not JSON.
    const fallback = res.status >= 500 ? 'The server is not responding. Try again in a minute.' : `Request failed (${res.status})`
    const error = new Error(body?.message || fallback)
    error.status = res.status
    throw error
  }
  return body
}

// Resolves to the logged-in user, or null when nobody is logged in.
export const getCurrentUser = () =>
  request('/auth/me').catch((error) => {
    if (error.status === 401) return null
    throw error
  })

export const register = (data) => request('/auth/register', { method: 'POST', data })
export const login = (data) => request('/auth/login', { method: 'POST', data })
export const logout = () => request('/auth/logout', { method: 'POST' })

export const getPasswords = () => request('/passwords')
export const addPassword = (data) => request('/passwords', { method: 'POST', data })
export const updatePassword = (id, data) => request(`/passwords/${id}`, { method: 'PATCH', data })
export const deletePassword = (id) => request(`/passwords/${id}`, { method: 'DELETE' })
