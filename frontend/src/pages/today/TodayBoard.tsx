import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { AlertTriangle, CalendarCheck, CloudRain, IndianRupee, Mic, PhoneIncoming, PhoneMissed, Package, Plus, Sprout, Tractor, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { StatusBadge } from '@/components/StatusBadge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import type { Alert } from '@/types'
import { cn } from '@/lib/utils'

const ACTIONS = [
  { to: '/bookings/new', label: 'nav.newBooking', hint: 'act.newHint', icon: Plus, primary: true, warm: false },
  { to: '/bookings/new?voice=1', label: 'act.speak', hint: 'act.speakHint', icon: Mic, primary: false, warm: true },
  { to: '/requests', label: 'nav.requests', hint: 'act.reqHint', icon: PhoneIncoming, primary: false, warm: false },
  { to: '/rain', label: 'nav.rain', hint: 'act.rainHint', icon: CloudRain, primary: false, warm: false },
]

const ALERT_STYLE: Record<Alert['kind'], { icon: typeof Wrench; cls: string }> = {
  BREAKDOWN: { icon: AlertTriangle, cls: 'bg-red-50 text-red-600' },
  SERVICE_DUE: { icon: Wrench, cls: 'bg-orange-50 text-orange-600' },
  LOW_STOCK: { icon: Package, cls: 'bg-amber-50 text-amber-600' },
  TOOL_OVERDUE: { icon: Sprout, cls: 'bg-sky-50 text-sky-600' },
  CALLBACK_LATE: { icon: PhoneMissed, cls: 'bg-violet-50 text-violet-600' },
}

export function TodayBoard() {
  const { t } = useT()
  const { user } = useAuth()
  const query = useQuery({ queryKey: ['today'], queryFn: api.dashboard.today })

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-sm text-muted-foreground">{format(new Date(), 'EEEE, d MMMM yyyy')}</div>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">
            {t('today.greeting')}, {user?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('today.greetingSub')}</p>
        </div>
      </div>

      {/* Big action cards: the four things the office does most, one tap each */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {ACTIONS.map(({ to, label, hint, icon: Icon, primary, warm }) => (
          <Link key={to} to={to} className={cn('group flex min-h-24 items-center gap-4 rounded-2xl p-4 shadow-soft transition-[background-color,transform] active:scale-[.98] md:p-5', primary ? 'bg-primary text-white hover:bg-primary/90' : 'border border-black/[.05] bg-white hover:bg-accent/60')}>
            <span className={cn('grid size-12 shrink-0 place-items-center rounded-xl', primary ? 'bg-white/15' : warm ? 'bg-truffle/10 text-truffle' : 'bg-accent text-primary')}><Icon className="size-6" /></span>
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold leading-tight">{t(label)}</span>
              <span className={cn('mt-0.5 block text-sm', primary ? 'text-white/80' : 'text-muted-foreground')}>{t(hint)}</span>
            </span>
          </Link>
        ))}
      </div>

      <QueryState query={query} rows={6}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label={t('today.bookings')} value={d.bookingsToday} icon={CalendarCheck} tone="green" />
              <StatCard label={t('today.machinesOut')} value={d.machinesOut} icon={Tractor} tone="amber" />
              <StatCard label={t('today.toolsOverdue')} value={d.toolsOverdue} icon={Sprout} tone="sky" />
              <StatCard label={t('today.unpaid')} value={formatRupees(d.unpaidThisWeek)} icon={IndianRupee} tone="rose" />
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <Card className="gap-0 py-0 xl:col-span-2">
                <CardHeader className="border-b py-4">
                  <CardTitle className="text-base">{t('today.jobs')}</CardTitle>
                </CardHeader>
                <CardContent className="px-0">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="pl-5">{t('common.token')}</TableHead>
                        <TableHead>{t('common.time')}</TableHead>
                        <TableHead>{t('common.farmer')}</TableHead>
                        <TableHead>{t('common.machine')}</TableHead>
                        <TableHead className="pr-5">{t('common.status')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.jobs.map((b) => (
                        <TableRow key={b.id}>
                          <TableCell className="pl-5 font-mono text-xs text-muted-foreground">#{b.token}</TableCell>
                          <TableCell className="tabular-nums">{b.start ? format(new Date(b.start), 'HH:mm') : '—'}</TableCell>
                          <TableCell>
                            <div className="font-medium">{b.farmerName}</div>
                            <div className="text-xs text-muted-foreground">{b.villageName}</div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <MachineIcon type={b.machineType} />
                              <div>
                                <div>{t(`machine.${b.machineType}`)}</div>
                                <div className="text-xs text-muted-foreground">{b.machineName && b.machineName !== '—' ? b.machineName : '—'}</div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="pr-5">
                            <StatusBadge status={b.status} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <Card className="gap-0 py-0">
                <CardHeader className="border-b py-4">
                  <CardTitle className="text-base">{t('today.alerts')}</CardTitle>
                </CardHeader>
                <CardContent className="divide-y px-0">
                  {d.alerts.map((a) => {
                    const { icon: Icon, cls } = ALERT_STYLE[a.kind]
                    return (
                      <div key={a.id} className="flex gap-3 px-5 py-3.5 text-sm">
                        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${cls}`}>
                          <Icon className="size-4" />
                        </span>
                        <div>
                          <div>{a.text}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">{format(new Date(a.at), 'HH:mm')}</div>
                        </div>
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </QueryState>
    </div>
  )
}
