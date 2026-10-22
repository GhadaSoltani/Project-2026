import { createContext, useContext, useEffect, useState } from 'react'
import { api, session, SESSION_EXPIRED } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // With a stored token we first check it with the server; without one we show the login.
  const [state, setState] = useState(() => ({ user: null, checking: Boolean(session.get()), notice: '' }))

  useEffect(() => {
    if (!session.get()) return
    api
      .me()
      .then((user) => setState({ user, checking: false, notice: '' }))
      .catch(() => setState({ user: null, checking: false, notice: '' }))
  }, [])

  useEffect(() => {
    const expire = () => setState({ user: null, checking: false, notice: 'Your session has ended. Please sign in again.' })
    window.addEventListener(SESSION_EXPIRED, expire)
    return () => window.removeEventListener(SESSION_EXPIRED, expire)
  }, [])

  const value = {
    ...state,
    async login(username, password) {
      const { token, user } = await api.login(username, password)
      session.set(token)
      setState({ user, checking: false, notice: '' })
    },
    logout() {
      session.clear()
      setState({ user: null, checking: false, notice: '' })
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
