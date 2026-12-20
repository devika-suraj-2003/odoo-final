import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { NAV } from './nav'
import { Sidebar } from './Sidebar'
import { useAuth } from '@/auth/AuthContext'
import { DemoBadge } from '@/components/DemoBadge'
import { LanguageMenu } from '@/components/LanguageMenu'
import { useT } from '@/i18n/I18nProvider'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { OfflineBar } from '@/components/OfflineBar'
import { VoiceNav } from '@/components/VoiceNav'

/**
 * Operator layout.
 * Phone and tablet: one 420px column, big touch targets, a bottom tab bar with the mic in the middle.
 * Laptop (1024px and wider): the office sidebar on the left, a top bar with the mic, and pages that use the full width.
 */
export function PhoneShell() {
  const { user, logout } = useAuth()
  const { t } = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const tabs = NAV.filter((n) => n.roles.includes('OPERATOR'))
  const onDark = 'text-inherit hover:bg-white/10 hover:text-white lg:hover:bg-muted lg:hover:text-foreground'

  return (
    <div className="app-bg min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 lg:block">
        <Sidebar />
      </aside>
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col bg-background shadow-soft lg:mx-0 lg:max-w-none lg:min-w-0 lg:flex-1 lg:bg-transparent lg:shadow-none">
        <header className="sticky top-0 z-30 flex items-center justify-between bg-brand-dark px-4 py-3.5 text-white lg:h-16 lg:border-b lg:border-black/[.06] lg:bg-white/85 lg:px-8 lg:py-0 lg:text-foreground lg:backdrop-blur-xl">
          <div>
            <div className="text-xs opacity-70">{t('app.name')}<span className="hidden lg:inline"> · {t('role.OPERATOR')}</span></div>
            <div className="font-semibold">{user?.name}</div>
          </div>
          <div className="flex items-center gap-1 lg:gap-2">
            <DemoBadge />
            <div className="hidden lg:block"><VoiceNav inline /></div>
            <LanguageMenu className={onDark} />
            <Button size="icon" variant="ghost" className={onDark} aria-label={t('top.logout')} title={t('top.logout')} onClick={() => { logout(); navigate('/login') }}>
              <LogOut />
            </Button>
          </div>
        </header>
        <OfflineBar />
        <main className="flex-1 p-4 pb-10 lg:px-8 lg:py-7">
          <div key={location.pathname} className="page-in mx-auto w-full lg:max-w-6xl"><Outlet /></div>
        </main>
        {/* Bottom bar on phones: 2 tabs, the big mic in the middle, 2 tabs. Each tab is 64px tall, icon above a short label */}
        <nav className="sticky bottom-0 grid grid-cols-5 border-t border-black/[.06] bg-white lg:hidden">
          {tabs.map(({ to, label, icon: Icon }, i) => (
            <NavLink
              key={to}
              to={to}
              style={{ gridColumn: i < 2 ? i + 1 : i + 2 }}
              className={({ isActive }) =>
                cn('flex h-16 flex-col items-center justify-center gap-1 px-1 text-center text-xs leading-tight text-muted-foreground', isActive && 'text-primary font-semibold')
              }
            >
              <Icon className="size-6" />
              {t(label)}
            </NavLink>
          ))}
          <VoiceNav />
        </nav>
      </div>
    </div>
  )
}
