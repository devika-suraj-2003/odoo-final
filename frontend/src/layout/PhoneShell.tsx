import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Languages, LogOut } from 'lucide-react'
import { NAV } from './nav'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { OfflineBar } from '@/components/OfflineBar'
import { VoiceNav } from '@/components/VoiceNav'

/** Operator layout: max 420px wide, big touch targets, bottom tab bar. */
export function PhoneShell() {
  const { user, logout } = useAuth()
  const { t, lang, setLang } = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const tabs = NAV.filter((n) => n.roles.includes('OPERATOR'))

  return (
    <div className="app-bg min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col bg-background shadow-soft">
        <header className="flex items-center justify-between bg-brand-dark px-4 py-3.5 text-white">
          <div>
            <div className="text-xs opacity-70">{t('app.name')}</div>
            <div className="font-semibold">{user?.name}</div>
          </div>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" className="text-inherit hover:bg-white/10 hover:text-white" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>
              <Languages /> {lang === 'en' ? 'हिंदी' : 'EN'}
            </Button>
            <Button size="icon" variant="ghost" className="text-inherit hover:bg-white/10 hover:text-white" aria-label={t('top.logout')} onClick={() => { logout(); navigate('/login') }}>
              <LogOut />
            </Button>
          </div>
        </header>
        <OfflineBar />
        <main className="flex-1 p-4 pb-10">
          <div key={location.pathname} className="page-in"><Outlet /></div>
        </main>
        {/* Bottom bar: 2 tabs, the big mic in the middle, 2 tabs. Each tab is 64px tall, icon above a short label */}
        <nav className="sticky bottom-0 grid grid-cols-5 border-t border-black/[.06] bg-white">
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
