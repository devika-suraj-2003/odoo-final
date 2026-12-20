import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CalendarCheck, Home, LogOut, PlusCircle, UserRound } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, farmerLoggedIn, farmerLogout } from '@/api/farmerApi'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import { initialsOf } from './KisanProfile'

const TABS = [
  { to: '/kisan', label: 'kisan.tabHome', icon: Home, end: true },
  { to: '/kisan/book', label: 'kisan.tabBook', icon: PlusCircle, end: false },
  { to: '/kisan/bookings', label: 'kisan.tabBookings', icon: CalendarCheck, end: false },
  { to: '/kisan/profile', label: 'kisan.tabProfile', icon: UserRound, end: false },
]

/** Farmer web app: a top bar with three sections, content up to 1280px wide. */
/**
 * Cards rise into place one after another in 3D on every page,
 * and lean gently toward the pointer while it moves over them.
 */
function useCards3D(page: string) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    let n = 0
    const tag = () =>
      root.querySelectorAll<HTMLElement>('[data-slot="card"]:not([data-pop])').forEach((el) => {
        el.dataset.pop = ''
        el.style.setProperty('--i', String(Math.min(n++, 10)))
      })
    tag()
    const mo = new MutationObserver(tag)
    mo.observe(root, { childList: true, subtree: true })

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let last: HTMLElement | null = null
    const move = (e: PointerEvent) => {
      if (reduced || e.pointerType !== 'mouse') return
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-slot="card"]')
      if (last && last !== card) { last.style.removeProperty('--rx'); last.style.removeProperty('--ry') }
      last = card
      if (!card) return
      const r = card.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width - 0.5
      const y = (e.clientY - r.top) / r.height - 0.5
      card.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`)
      card.style.setProperty('--ry', `${(x * 6).toFixed(2)}deg`)
    }
    const leave = () => { if (last) { last.style.removeProperty('--rx'); last.style.removeProperty('--ry'); last = null } }
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerleave', leave)
    return () => {
      mo.disconnect()
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerleave', leave)
    }
  }, [page])
  return ref
}

export function KisanShell() {
  const { t } = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const mainRef = useCards3D(location.pathname)
  const me = useQuery({ queryKey: ['kisan-me'], queryFn: farmerApi.me, enabled: farmerLoggedIn(), retry: false })

  if (!farmerLoggedIn() || toApiError(me.error).status === 401) {
    farmerLogout()
    return <Navigate to="/" replace />
  }
  const logout = () => { farmerLogout(); navigate('/', { replace: true }) }

  return (
    <div className="kisan-app relative min-h-dvh">
      {/* The same live 3D farm as the login, softened behind the app */}
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="kisan-veil pointer-events-none fixed inset-0 z-0" />
      <header className="sticky top-0 z-30 border-b border-white/70 bg-[rgb(255_254_250/0.94)] shadow-[0_1px_0_rgb(0_0_0/0.03)]">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 md:h-16 md:flex-nowrap md:px-8 md:py-0">
          <Logo subtitle={t('kisan.portal')} />
          {/* On phones the sections get their own row under the logo */}
          <nav className="order-last flex basis-full gap-1 overflow-x-auto md:order-none md:flex-1 md:basis-0">
            {TABS.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => cn('flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium whitespace-nowrap md:px-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-green-50 text-green-800 hover:bg-green-50 hover:text-green-800')}>
                <Icon className="hidden size-4 sm:block" />
                {t(label)}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageMenu />
            {/* The farmer's photo, or initials until one is added. It opens the profile. */}
            <NavLink to="/kisan/profile" title={t('kisan.tabProfile')} className="flex items-center gap-2 rounded-full p-0.5 pr-2 transition-colors hover:bg-muted">
              <Avatar className="size-9 ring-2 ring-green-600/30">
                {me.data?.photo && <AvatarImage src={me.data.photo} alt={me.data.name} />}
                <AvatarFallback className="bg-green-100 text-xs font-semibold text-green-800">{initialsOf(me.data?.name)}</AvatarFallback>
              </Avatar>
              <div className="hidden text-sm leading-tight sm:block">
                <div className="font-medium">{me.data?.name}</div>
                <div className="text-xs text-muted-foreground">{me.data?.phone}</div>
              </div>
            </NavLink>
            <Button size="icon" variant="ghost" aria-label={t('top.logout')} title={t('top.logout')} onClick={logout}><LogOut /></Button>
          </div>
        </div>
      </header>
      <main ref={mainRef} className="relative z-10 mx-auto max-w-[1280px] px-4 py-8 md:px-8">
        {me.error && (
          <div role="alert" className="mb-6 rounded-lg border border-destructive/30 bg-white p-4 text-sm text-destructive">
            <p>{toApiError(me.error).error}</p>
            <button type="button" onClick={() => me.refetch()} className="mt-2 font-semibold underline underline-offset-2">{t('common.retry')}</button>
          </div>
        )}
        <div key={location.pathname} className="page-in"><Outlet /></div>
      </main>
    </div>
  )
}
