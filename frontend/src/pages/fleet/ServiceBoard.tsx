import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { formatDistanceToNowStrict } from 'date-fns'
import { toast } from 'sonner'
import { CheckCircle2, Hammer, Package, PackageX } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import type { Id, BreakdownReport, Part } from '@/types'
import { hoursToService, SERVICE_SOON } from './fleetUtil'

export function ServiceBoard({ historyOnly = false }: { historyOnly?: boolean }) {
  const { t } = useT()
  const qc = useQueryClient()
  const machines = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  const bds = useQuery({ queryKey: ['breakdowns'], queryFn: api.fleet.breakdowns })
  const parts = useQuery({ queryKey: ['parts'], queryFn: api.parts.list })
  const set = useMutation({
    mutationFn: ({ id, s }: { id: Id; s: BreakdownReport['status'] }) => api.fleet.setBreakdown(id, s),
    onSuccess: (b) => { ['breakdowns', 'machines', 'parts'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); if (b.status === 'FIXED') toast.success(t('mech.fixedToast', { name: b.machineName ?? '' })) },
    onError: (e) => toast.error(toApiError(e).error),
  })

  if (historyOnly)
    return (
      <div>
        <PageHeader title={t('nav.breakdowns')} description={t('mech.historyHint')} />
        <QueryState query={bds}>{(list) => <Card className="gap-0 divide-y py-0">{list.map((b) => <BreakdownCard key={b.id} b={b} parts={parts.data ?? []} />)}</Card>}</QueryState>
      </div>
    )

  return (
    <div>
      <PageHeader title={t('nav.serviceBoard')} description={t('mech.hint')} />
      <QueryState query={bds}>
        {(list) => {
          const open = list.filter((b) => b.status === 'OPEN')
          const fixing = list.filter((b) => b.status === 'FIXING')
          const due = (machines.data ?? []).map((m) => ({ m, h: hoursToService(m) })).filter((x) => x.h !== null && x.h <= SERVICE_SOON).sort((a, b) => a.h! - b.h!)
          return (
            <div className="grid items-start gap-5 lg:grid-cols-3">
              <Column title={t('mech.broken')} count={open.length} tone="red">
                {open.map((b) => <BreakdownCard key={b.id} b={b} parts={parts.data ?? []} action={<Button size="sm" onClick={() => set.mutate({ id: b.id, s: 'FIXING' })}><Hammer /> {t('mech.startRepair')}</Button>} />)}
              </Column>
              <Column title={t('mech.inRepair')} count={fixing.length} tone="amber">
                {fixing.map((b) => <BreakdownCard key={b.id} b={b} parts={parts.data ?? []} action={<Button size="sm" onClick={() => set.mutate({ id: b.id, s: 'FIXED' })}><CheckCircle2 /> {t('mech.fixed')}</Button>} />)}
              </Column>
              <Column title={t('mech.serviceDue')} count={due.length} tone="sky">
                {due.map(({ m, h }) => (
                  <Link key={m.id} to={`/machines/${m.id}`} className="flex items-center gap-3 p-4 hover:bg-muted/40">
                    <MachineIcon type={m.type} />
                    <div className="flex-1"><div className="font-medium">{m.name}</div><div className={cn('text-xs', h! < 0 ? 'font-medium text-red-600' : 'text-amber-700')}>{h! < 0 ? t('fleet.overdueBy', { n: String(-h!) }) : t('fleet.hoursLeft', { n: String(h) })}</div></div>
                  </Link>
                ))}
              </Column>
            </div>
          )
        }}
      </QueryState>
    </div>
  )
}

function Column({ title, count, tone, children }: { title: string; count: number; tone: 'red' | 'amber' | 'sky'; children: React.ReactNode }) {
  const { t } = useT()
  const dot = { red: 'bg-red-500', amber: 'bg-amber-500', sky: 'bg-sky-500' }[tone]
  return (
    <Card className="gap-0 py-0">
      <div className="flex items-center gap-2 border-b px-4 py-3 font-semibold"><span className={cn('size-2 rounded-full', dot)} /> {title} <span className="ml-auto text-sm font-normal text-muted-foreground">{count}</span></div>
      <div className="divide-y">{count === 0 ? <p className="p-4 text-sm text-muted-foreground">{t('q.none')}</p> : children}</div>
    </Card>
  )
}

function BreakdownCard({ b, parts, action }: { b: BreakdownReport; parts: Part[]; action?: React.ReactNode }) {
  const { t } = useT()
  const part = parts.find((p) => p.id === b.partId)
  return (
    <div className="space-y-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/machines/${b.machineId}`} className="font-medium hover:underline">{b.machineName}</Link>
        <span className="text-xs text-muted-foreground">{formatDistanceToNowStrict(new Date(b.at), { addSuffix: true })}</span>
      </div>
      <p className="text-sm">{b.note}</p>
      {b.photoUrl && (
        <a href={b.photoUrl} target="_blank" rel="noreferrer" className="block w-fit" aria-label={t('bd.photo')}>
          <img src={b.photoUrl} alt={t('bd.photo')} className="h-36 w-auto max-w-full rounded-lg border object-cover" />
        </a>
      )}
      <div className="text-xs text-muted-foreground">{t('mech.reportedBy', { name: b.reportedBy })}{b.status === 'FIXED' && ` · ${t('bstatus.FIXED')}`}</div>
      {part && (
        <div className={cn('flex items-center gap-1.5 text-xs font-medium', part.qty > 0 ? 'text-green-700' : 'text-red-600')}>
          {part.qty > 0 ? <Package className="size-3.5" /> : <PackageX className="size-3.5" />}
          {part.qty > 0 ? t('bd.inStock', { part: part.name, qty: String(part.qty) }) : t('bd.outOfStock', { part: part.name })}
        </div>
      )}
      {b.affectedTokens.length > 0 && b.status !== 'FIXED' && <div className="text-xs text-amber-700">{t('mech.waiting', { tokens: b.affectedTokens.map((x) => `#${x}`).join(', ') })}</div>}
      {action}
    </div>
  )
}
