import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, TOKEN_KEY, type RegisterInput } from '@/api/api'
import type { Role, User } from '@/types'

interface AuthValue {
  user: User | null
  loading: boolean
  login: (phone: string, password: string) => Promise<User>
  register: (input: RegisterInput) => Promise<User>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export const HOME_BY_ROLE: Record<Role, string> = {
  OWNER: '/dashboard',
  MANAGER: '/today',
  OPERATOR: '/op/jobs',
  MECHANIC: '/mechanic',
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)))

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return
    api.auth
      .me()
      .then(setUser)
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false))
  }, [])

  // Role colour theme (see index.css)
  useEffect(() => {
    if (user) document.documentElement.dataset.role = user.role
    else delete document.documentElement.dataset.role
  }, [user])

  const register = useCallback(async (input: RegisterInput) => {
    const { token, user } = await api.auth.register(input)
    localStorage.setItem(TOKEN_KEY, token)
    setUser(user)
    return user
  }, [])

  const login = useCallback(async (phone: string, password: string) => {
    const { token, user } = await api.auth.login(phone, password)
    localStorage.setItem(TOKEN_KEY, token)
    setUser(user)
    return user
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
