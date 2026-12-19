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
      <div className="flex h-16 items-center gap-2.5 px-5">
        <Logo light subtitle={user ? t(`role.${user.role}`) : undefined} />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g} className="mt-5 first:mt-1">
            <div className="px-3 pb-2 text-xs font-medium text-mint/55">{t(`navgroup.${g}`)}</div>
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
                        'flex h-10 items-center gap-3 rounded-xl px-3 text-[15px] text-sidebar-foreground/80 transition-colors hover:bg-white/[.07] hover:text-white',
                        isActive && 'bg-mint font-medium text-brand-dark hover:bg-mint hover:text-brand-dark',
                      )
                    }
                  >
                    <Icon className="size-[18px]" />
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
