// Thin client for the FastAPI backend (same origin in production, proxied in dev).

const TOKEN_KEY = 'prospect-radar-token'

export const session = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token)
    } catch {
      /* private mode: the session lasts until the page is closed */
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* nothing to clear */
    }
  },
}

// Fired when the server rejects the stored session (expired, or password changed).
export const SESSION_EXPIRED = 'prospect-radar:session-expired'

async function request(path, options = {}) {
  const token = session.get()
  const headers = { ...(options.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(path, { ...options, headers })
  if (response.status === 401 && token) {
    session.clear()
    window.dispatchEvent(new Event(SESSION_EXPIRED))
  }
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      message = (await response.json()).detail || message
    } catch {
      /* not JSON */
    }
    throw new Error(message)
  }
  return response
}

const getJson = async (path) => (await request(path)).json()
const postJson = async (path, body) =>
  (await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()

export function toQuery(params) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === false) return
    query.set(key, Array.isArray(value) ? value.join(',') : String(value))
  })
  return query.toString()
}

export const api = {
  // authentication
  login: (username, password) => postJson('/api/auth/login', { username, password }),
  me: () => getJson('/api/auth/me'),
  forgot: (identifier) => postJson('/api/auth/forgot', { identifier }),
  reset: (identifier, code, newPassword) =>
    postJson('/api/auth/reset', { identifier, code, new_password: newPassword }),

  // data
  summary: () => getJson('/api/summary'),
  options: () => getJson('/api/options'),
  model: () => getJson('/api/model'),
  map: (minScore) => getJson(`/api/map?min_score=${minScore}`),
  market: () => getJson('/api/market'),
  prospects: (params) => getJson(`/api/prospects?${toQuery(params)}`),
  prospect: (id) => getJson(`/api/prospects/${id}`),
  score: (body) => postJson('/api/score', body),

  exportCsv: (params) => download(`/api/prospects/export?${toQuery(params)}`, 'prospects.csv'),

  // batch CSV scoring
  batchUpload: async (file) =>
    (await request(`/api/batch?filename=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/csv' },
      body: file,
    })).json(),
  batchReport: (id) => getJson(`/api/batch/${id}`),
  batchRows: (id, params) => getJson(`/api/batch/${id}/rows?${toQuery(params)}`),
  batchRow: (id, rowId) => getJson(`/api/batch/${id}/rows/${rowId}`),
  batchExport: (id, filename) => download(`/api/batch/${id}/export`, filename),
}

// Downloads need the session header, so the file is fetched and saved from memory.
async function download(path, filename) {
  const blob = await (await request(path)).blob()
  saveBlob(blob, filename)
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: filename })
  link.click()
  URL.revokeObjectURL(url)
}
