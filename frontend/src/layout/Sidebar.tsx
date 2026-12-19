import { NavLink } from 'react-router-dom'
import { NAV } from './nav'
import { Logo } from '@/components/Logo'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const { t } = useT()
  const items = NAV.filter((n) => user && n.roles.includes(user.role))
  const groups = [...new Set(items.map((i) => i.group))]

  return (
    <div className="brand-panel flex h-full flex-col text-sidebar-foreground">
      <div className="flex h-14 items-center gap-2.5 border-b border-white/10 px-4">
        <Logo light subtitle={user ? t(`role.${user.role}`) : undefined} />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-3">
        {groups.map((g) => (
          <div key={g} className="mb-4">
            <div className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-green-200/60">{t(`navgroup.${g}`)}</div>
            <div className="space-y-0.5">
              {items
                .filter((i) => i.group === g)
                .map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/parts' || to === '/mechanic'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-md px-3 py-1.5 text-sm text-green-50/85 transition-colors hover:bg-white/8 hover:text-white',
                        isActive && 'bg-white font-medium text-green-800 shadow-sm hover:bg-white hover:text-green-800',
                      )
                    }
                  >
                    <Icon className="size-4" />
                    {t(label)}
                  </NavLink>
                ))}
            </div>
          </div>
        ))}
      </nav>
    </div>
  )
}
