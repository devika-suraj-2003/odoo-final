import { useQuery } from '@tanstack/react-query'
import { Bell, Languages, LogOut, Menu, Moon, Search, Type } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { api } from '@/api/api'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RainGauge } from '@/components/RainGauge'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { user, logout } = useAuth()
  const { t, lang, setLang } = useT()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const rain = useQuery({ queryKey: ['rain'], queryFn: api.rain.totals })
  const today = useQuery({ queryKey: ['today'], queryFn: api.dashboard.today, enabled: user?.role !== 'OPERATOR' })
  const alertCount = today.data?.alerts.length ?? 0

  const toggleClass = (cls: string) => document.documentElement.classList.toggle(cls)
  const initials = user?.name.split(' ').map((p) => p[0]).slice(0, 2).join('') ?? ''

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-black/[.05] bg-background/90 px-4 backdrop-blur md:px-8">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Open menu">
        <Menu />
      </Button>

      <form
        className="relative hidden max-w-sm flex-1 md:block"
        onSubmit={(e) => {
          e.preventDefault()
          if (q.trim()) navigate(`/farmers?search=${encodeURIComponent(q.trim())}`)
        }}
      >
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('top.search')} className="h-9 bg-white pl-8 shadow-none" />
      </form>

      <div className="ml-auto flex items-center gap-1.5">
        <div className="hidden gap-1.5 sm:flex">
          {rain.data?.map((r) => <RainGauge key={r.districtId} district={r.districtName} mm={r.mm} />)}
        </div>

        <Button variant="ghost" size="sm" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} aria-label="Switch language">
          <Languages /> {lang === 'en' ? 'हिंदी' : 'English'}
        </Button>

        {user?.role !== 'OPERATOR' && (
          <Button variant="ghost" size="icon" className="relative" onClick={() => navigate('/today')} aria-label="Alerts">
            <Bell />
            {alertCount > 0 && (
              <span className="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-destructive text-[10px] text-white">
                {alertCount}
              </span>
            )}
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full" aria-label="User menu">
              <Avatar>
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>
              {user?.name}
              <div className="text-xs font-normal text-muted-foreground">{user && t(`role.${user.role}`)}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => toggleClass('big-text')}>
              <Type /> {t('top.bigText')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleClass('dark')}>
              <Moon /> {t('top.darkMode')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                logout()
                navigate('/login')
              }}
            >
              <LogOut /> {t('top.logout')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
