import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isSameDay, format } from 'date-fns'
import { CheckCircle2, CloudRain, ExternalLink, Play } from 'lucide-react'
import { api, live } from '@/api/api'
import { Logo } from '@/components/Logo'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import type { Id, Booking } from '@/types'

function useQueue() {
  const q = useQuery({ queryKey: ['bookings'], queryFn: () => api.bookings.list(), refetchInterval: 15_000 })
  const items = q.data?.items ?? []
  const today = items.filter((b) => b.start && isSameDay(new Date(b.start), new Date())).sort((a, b) => a.start!.localeCompare(b.start!))
  return {
    q,
    working: today.filter((b) => b.status === 'IN_PROGRESS'),
    next: today.filter((b) => b.status === 'CONFIRMED'),
    done: today.filter((b) => b.status === 'DONE'),
    waiting: items.filter((b) => b.status === 'WAITING_RAIN'),
  }
}

/** Manager view: move tokens along the day. */
export function QueueManage() {
  const { t } = useT()
  const qc = useQueryClient()
  const { working, next, done, waiting } = useQueue()
  const set = useMutation({ mutationFn: ({ id, s }: { id: Id; s: Booking['status'] }) => api.bookings.setStatus(id, s), onSuccess: () => qc.invalidateQueries({ queryKey: ['bookings'] }) })
  const row = (b: Booking, action?: React.ReactNode) => (
    <div key={b.id} className="flex items-center gap-3 px-5 py-3">
      <span className="w-14 font-mono text-lg font-semibold">#{b.token}</span>
      <MachineIcon type={b.machineType} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{b.farmerName} · {b.villageName}</div>
        <div className="text-xs text-muted-foreground">{b.start && format(new Date(b.start), 'h:mm a')} · {b.machineName} · {b.operatorName}</div>
      </div>
      <StatusBadge status={b.status} />
      {action}
    </div>
  )
  return (
    <div>
      <PageHeader title={t('nav.queue')} description={t('q.hint')} actions={<Button variant="outline" asChild><a href="/queue" target="_blank" rel="noreferrer"><ExternalLink /> {t('q.openBoard')}</a></Button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="gap-0 divide-y py-0">
          <div className="px-5 py-3 font-semibold">{t('q.working')} ({working.length})</div>
          {working.length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">{t('q.none')}</p>}
          {working.map((b) => row(b, live('bookings') ? undefined : <Button size="sm" variant="outline" onClick={() => set.mutate({ id: b.id, s: 'DONE' })}><CheckCircle2 /> {t('q.markDone')}</Button>))}
        </Card>
        <Card className="gap-0 divide-y py-0">
          <div className="px-5 py-3 font-semibold">{t('q.next')} ({next.length})</div>
          {next.length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">{t('q.none')}</p>}
          {next.map((b) => row(b, live('bookings') ? <span className="text-xs text-muted-foreground">{t('q.onPhone')}</span> : <Button size="sm" onClick={() => set.mutate({ id: b.id, s: 'IN_PROGRESS' })}><Play /> {t('q.start')}</Button>))}
        </Card>
      </div>
      <div className="mt-4 flex flex-wrap gap-5 text-sm text-muted-foreground">
        <span>{t('q.doneToday', { n: String(done.length) })}</span>
        <span className="flex items-center gap-1.5"><CloudRain className="size-4 text-sky-600" /> {t('q.waitingRain', { n: String(waiting.length) })}</span>
      </div>
    </div>
  )
}

/** Public token board for the office TV or the farmer's phone. No login. */
export function PublicQueue() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['public-queue'], queryFn: api.queue.board, refetchInterval: 10_000 })
  const { working, next, waiting } = q.data ?? { working: [], next: [], waiting: 0 }
  return (
    <div className="brand-panel min-h-svh p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between">
          <Logo light subtitle="टोकन बोर्ड · Token board" />
          <div className="text-right text-sm text-green-100">{format(new Date(), 'EEEE, d MMM')}<br />{format(new Date(), 'h:mm a')}</div>
        </div>
        <h2 className="mt-10 font-deva text-lg text-green-100">अभी काम चल रहा है · Working now</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {working.length === 0 && <p className="text-green-100">—</p>}
          {working.map((b) => (
            <div key={`${b.machineType}-${b.token}`} className="rounded-xl bg-white p-5 text-slate-900 shadow-lg">
              <div className="font-mono text-5xl font-bold text-green-700">#{b.token}</div>
              <div className="mt-2 font-medium">{b.villageName}</div>
              <div className="text-sm text-slate-500">{t(`machine.${b.machineType}`)}</div>
            </div>
          ))}
        </div>
        <h2 className="mt-10 font-deva text-lg text-green-100">अगला नंबर · Up next</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {next.length === 0 && <p className="text-green-100">—</p>}
          {next.map((b) => (
            <div key={`${b.machineType}-${b.token}`} className="rounded-xl bg-white/10 px-5 py-3 ring-1 ring-white/20">
              <div className="font-mono text-3xl font-bold">#{b.token}</div>
              <div className="text-sm text-green-100">{b.start && format(new Date(b.start), 'h:mm a')} · {b.villageName}</div>
              <div className="text-xs text-green-100/80">{t(`machine.${b.machineType}`)}</div>
            </div>
          ))}
        </div>
        <div className="mt-10 flex items-center gap-2 font-deva text-green-100">
          <CloudRain className="size-5" /> बारिश का इंतज़ार: {waiting} बुकिंग · Waiting for rain: {waiting}
        </div>
      </div>
    </div>
  )
}
