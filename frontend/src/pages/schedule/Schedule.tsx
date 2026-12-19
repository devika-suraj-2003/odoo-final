import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, format, isSameDay } from 'date-fns'
import { ChevronLeft, ChevronRight, CloudRain, Plus, Wrench } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { TRAVEL_MINUTES } from '@/lib/booking'
import { cn } from '@/lib/utils'
import { OptimiseDay } from './OptimiseDay'
import type { Booking, BookingStatus, MachineType } from '@/types'

const FROM = 5
const TO = 21
const SPAN = TO - FROM
const BAR: Record<BookingStatus, string> = {
  REQUESTED: 'bg-slate-200 text-slate-800',
  WAITING_RAIN: 'bg-sky-100 text-sky-900',
  CONFIRMED: 'bg-green-600 text-white',
  IN_PROGRESS: 'bg-amber-500 text-white',
  DONE: 'bg-slate-300 text-slate-700',
  CANCELLED: 'bg-red-100 text-red-800 line-through',
}
const pct = (d: Date) => ((d.getHours() + d.getMinutes() / 60 - FROM) / SPAN) * 100

export function Schedule() {
  const { t } = useT()
  const [day, setDay] = useState(new Date())
  const [type, setType] = useState<MachineType | 'ALL'>('ALL')
  const machines = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  const bookings = useQuery({ queryKey: ['bookings'], queryFn: () => api.bookings.list() })

  const dayJobs = (bookings.data?.items ?? []).filter((b) => b.start && isSameDay(new Date(b.start), day) && b.status !== 'CANCELLED')
  const waiting = (bookings.data?.items ?? []).filter((b) => b.status === 'WAITING_RAIN')
  const isToday = isSameDay(day, new Date())
  const now = new Date()

  return (
    <div>
      <PageHeader title={t('nav.schedule')} description={t('sch.hint')} actions={<><OptimiseDay jobs={dayJobs} /><Button asChild><Link to="/bookings/new"><Plus /> {t('nav.newBooking')}</Link></Button></>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-lg border bg-card p-1">
          <Button size="icon" variant="ghost" className="size-8" onClick={() => setDay((d) => addDays(d, -1))} aria-label={t('sch.prev')}><ChevronLeft /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{isToday ? t('sch.today') : format(day, 'EEE, d MMM')}</span>
          <Button size="icon" variant="ghost" className="size-8" onClick={() => setDay((d) => addDays(d, 1))} aria-label={t('sch.next')}><ChevronRight /></Button>
        </div>
        {!isToday && <Button size="sm" variant="outline" onClick={() => setDay(new Date())}>{t('sch.today')}</Button>}
        <Tabs value={type} onValueChange={(v) => setType(v as typeof type)} className="ml-auto">
          <TabsList>
            <TabsTrigger value="ALL">{t('sch.all')}</TabsTrigger>
            {(['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER'] as MachineType[]).map((m) => <TabsTrigger key={m} value={m}>{t(`machine.${m}`)}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      </div>

      <QueryState query={machines}>
        {(list) => (
          <Card className="gap-0 overflow-x-auto py-0">
            <div className="min-w-[900px]">
              <div className="grid grid-cols-[180px_1fr] border-b bg-muted/40 text-xs text-muted-foreground">
                <div className="px-4 py-2">{t('sch.machine')}</div>
                <div className="relative h-8">
                  {Array.from({ length: SPAN }, (_, i) => (
                    <span key={i} className="absolute top-2 -translate-x-1/2" style={{ left: `${(i / SPAN) * 100}%` }}>{i === 0 ? '' : format(new Date(2000, 0, 1, FROM + i), 'ha').toLowerCase()}</span>
                  ))}
                </div>
              </div>
              {list.filter((m) => type === 'ALL' || m.type === type).map((m) => {
                const jobs = dayJobs.filter((b) => b.machineId === m.id || b.tractorId === m.id)
                return (
                  <div key={m.id} className="grid grid-cols-[180px_1fr] border-b last:border-0">
                    <div className="flex items-center gap-2.5 px-4 py-2.5 text-sm">
                      <MachineIcon type={m.type} />
                      <span className="truncate font-medium">{m.name}</span>
                    </div>
                    <div className="relative h-12">
                      {Array.from({ length: SPAN }, (_, i) => <span key={i} className="absolute inset-y-0 border-l border-dashed border-border/70" style={{ left: `${(i / SPAN) * 100}%` }} />)}
                      {m.status === 'BROKEN' && (
                        <div className="absolute inset-1.5 flex items-center gap-2 rounded-md bg-[repeating-linear-gradient(135deg,#fee2e2_0_8px,#fef2f2_8px_16px)] px-3 text-xs font-medium text-red-700"><Wrench className="size-3.5" /> {t('sch.inRepair')}</div>
                      )}
                      {jobs.map((b) => <Bar key={b.id} b={b} pulled={b.tractorId === m.id && b.machineId !== m.id} />)}
                      {isToday && now.getHours() >= FROM && now.getHours() < TO && <span className="absolute inset-y-0 w-0.5 bg-red-500" style={{ left: `${pct(now)}%` }} />}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        )}
      </QueryState>

      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <Legend cls="bg-green-600" label={t('status.CONFIRMED')} />
        <Legend cls="bg-amber-500" label={t('status.IN_PROGRESS')} />
        <Legend cls="bg-slate-300" label={t('status.DONE')} />
        <Legend cls="bg-[repeating-linear-gradient(135deg,#cbd5e1_0_3px,transparent_3px_6px)]" label={t('sch.travel', { min: String(TRAVEL_MINUTES) })} />
      </div>

      <Card className="mt-5 gap-3 p-5">
        <div className="flex items-center gap-2 font-semibold"><CloudRain className="size-4 text-sky-600" /> {t('sch.waiting', { n: String(waiting.length) })}</div>
        {waiting.length === 0 ? <p className="text-sm text-muted-foreground">{t('sch.noWaiting')}</p> : (
          <div className="flex flex-wrap gap-2">
            {waiting.map((b) => (
              <span key={b.id} className="inline-flex items-center gap-2 rounded-lg border bg-sky-50/60 px-3 py-1.5 text-sm">
                <MachineIcon type={b.machineType} className="size-6" /> #{b.token} {b.farmerName} · {b.villageName}
              </span>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function Bar({ b, pulled }: { b: Booking; pulled: boolean }) {
  const s = new Date(b.start!)
  const e = new Date(b.end!)
  const left = Math.max(0, pct(s))
  const width = Math.max(2, Math.min(100, pct(e)) - left)
  const travel = ((b.travelMinutesBefore ?? TRAVEL_MINUTES) / 60 / SPAN) * 100
  return (
    <>
      <span className="absolute top-3 bottom-3 rounded-l-sm bg-[repeating-linear-gradient(135deg,#cbd5e1_0_3px,transparent_3px_6px)]" style={{ left: `${Math.max(0, left - travel)}%`, width: `${Math.min(travel, left)}%` }} />
      <div title={`#${b.token} ${b.farmerName} · ${format(s, 'h:mm a')}–${format(e, 'h:mm a')}`}
        className={cn('absolute top-1.5 bottom-1.5 flex items-center overflow-hidden rounded-md px-2 text-xs font-medium whitespace-nowrap shadow-sm', BAR[b.status], pulled && 'opacity-80 ring-2 ring-white ring-inset')}
        style={{ left: `${left}%`, width: `${width}%` }}>
        #{b.token} {b.farmerName} · {b.villageName}
      </div>
    </>
  )
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={cn('size-3 rounded-sm', cls)} /> {label}</span>
}
