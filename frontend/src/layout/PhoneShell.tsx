import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Languages, LogOut } from 'lucide-react'
import { NAV } from './nav'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { OfflineBar } from '@/components/OfflineBar'

/** Operator layout: max 420px wide, big touch targets, bottom tab bar. */
export function PhoneShell() {
  const { user, logout } = useAuth()
  const { t, lang, setLang } = useT()
  const navigate = useNavigate()
  const tabs = NAV.filter((n) => n.roles.includes('OPERATOR'))

  return (
    <div className="app-bg min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-[420px] flex-col bg-background/60 shadow-sm">
        <header className="flex items-center justify-between bg-brand-dark px-4 py-3 text-white">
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
        <main className="flex-1 p-4">
          <Outlet />
        </main>
        <nav className="sticky bottom-0 grid grid-cols-4 border-t bg-background">
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn('flex flex-col items-center gap-1 px-1 py-2.5 text-center text-[11px] leading-tight text-muted-foreground', isActive && 'text-primary font-medium')
              }
            >
              <Icon className="size-5" />
              {t(label)}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
