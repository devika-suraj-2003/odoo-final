import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { HOME_BY_ROLE, useAuth } from './AuthContext'
import type { Role } from '@/types'

/** Sends logged-out users to /login and wrong roles to their own home page. */
export function RequireRole({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <div className="grid h-dvh place-items-center text-muted-foreground">Loading…</div>
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role]} replace />
  return <>{children}</>
}
