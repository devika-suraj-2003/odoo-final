import { useQuery } from '@tanstack/react-query'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CalendarCheck, Home, LogOut, PlusCircle } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, farmerLoggedIn, farmerLogout } from '@/api/farmerApi'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'

const TABS = [
  { to: '/kisan', label: 'kisan.tabHome', icon: Home, end: true },
  { to: '/kisan/book', label: 'kisan.tabBook', icon: PlusCircle, end: false },
  { to: '/kisan/bookings', label: 'kisan.tabBookings', icon: CalendarCheck, end: false },
]

/** Farmer web app: a top bar with three sections, content up to 1150px wide. */
export function KisanShell() {
  const { t } = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const me = useQuery({ queryKey: ['kisan-me'], queryFn: farmerApi.me, enabled: farmerLoggedIn(), retry: false })

  if (!farmerLoggedIn() || toApiError(me.error).status === 401) {
    farmerLogout()
    return <Navigate to="/kisan/login" replace />
  }
  const logout = () => { farmerLogout(); navigate('/kisan/login', { replace: true }) }
  const initials = me.data?.name.split(' ').map((p) => p[0]).slice(0, 2).join('') ?? ''

  return (
    <div className="app-bg min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-black/[.06] bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1150px] items-center gap-6 px-4 md:px-8">
          <Logo subtitle={t('kisan.portal')} />
          <nav className="flex flex-1 gap-1 overflow-x-auto">
            {TABS.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cn('flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-green-50 text-green-800 hover:bg-green-50 hover:text-green-800')}>
                <Icon className="size-4" />
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageMenu />
            <div className="hidden items-center gap-2 sm:flex">
              <Avatar className="size-8"><AvatarFallback className="bg-green-100 text-xs text-green-800">{initials}</AvatarFallback></Avatar>
              <div className="text-sm leading-tight">
                <div className="font-medium">{me.data?.name}</div>
                <div className="text-xs text-muted-foreground">{me.data?.phone}</div>
              </div>
            </div>
            <Button size="icon" variant="ghost" aria-label={t('top.logout')} title={t('top.logout')} onClick={logout}><LogOut /></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1150px] px-4 py-8 md:px-8">
        <div key={location.pathname} className="page-in"><Outlet /></div>
      </main>
    </div>
  )
}
