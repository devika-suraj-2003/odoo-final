import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, CheckCircle2, Fuel, Loader2, Wrench } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/I18nProvider'
import { cn, toId } from '@/lib/utils'
import { MACHINE_STATUS } from './Machines'
import { hoursToService } from './fleetUtil'

export function MachineDetail() {
  const { t } = useT()
  const id = toId(useParams().id)!
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['machine', id], queryFn: () => api.fleet.machine(id) })
  const [note, setNote] = useState('')
  const service = useMutation({
    mutationFn: () => api.fleet.service(id, note || 'Routine service'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['machine', id] }); qc.invalidateQueries({ queryKey: ['machines'] }); setNote(''); toast.success(t('fleet.serviced')) },
  })
  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/machines" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> {t('nav.machines')}</Link>
      <QueryState query={q}>
        {({ machine: m, services, fills, breakdowns }) => {
          const h = hoursToService(m)
          const avg = fills.length ? fills.reduce((s, f) => s + f.litres, 0) / fills.reduce((s, f) => s + f.hoursWorked, 0) : null
          return (
            <div className="space-y-5">
              <Card className="flex-row flex-wrap items-center gap-5 p-5">
                <MachineIcon type={m.type} className="size-12 [&_svg]:size-6" />
                <div className="mr-auto">
                  <h1 className="text-2xl font-semibold">{m.name}</h1>
                  <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">{t(`machine.${m.type}`)} <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', MACHINE_STATUS[m.status])}>{t(`mstatus.${m.status}`)}</span></div>
                </div>
                <Stat label={t('fleet.engineHours')} value={m.engineHours ? m.engineHours.toLocaleString('en-IN') : '—'} />
                <Stat label={t('fleet.nextService')} value={h === null ? '—' : h < 0 ? t('fleet.overdueBy', { n: String(-h) }) : t('fleet.hoursLeft', { n: String(h) })} warn={h !== null && h < 0} />
                <Stat label={t('fleet.dieselRate')} value={avg ? `${avg.toFixed(1)} L/hr` : '—'} sub={m.expectedLitresPerHour ? t('fleet.expected', { n: String(m.expectedLitresPerHour) }) : undefined} warn={!!avg && !!m.expectedLitresPerHour && avg > m.expectedLitresPerHour * 1.2} />
              </Card>

              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="gap-3 p-5">
                  <h2 className="flex items-center gap-2 font-semibold"><Wrench className="size-4" /> {t('fleet.serviceHistory')}</h2>
                  {h !== null && (
                    <div className="flex gap-2">
                      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('fleet.serviceNote')} />
                      <Button onClick={() => service.mutate()} disabled={service.isPending}>{service.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {t('fleet.markServiced')}</Button>
                    </div>
                  )}
                  {services.length === 0 && <p className="text-sm text-muted-foreground">{t('q.none')}</p>}
                  {services.map((s) => (
                    <div key={s.id} className="flex justify-between gap-3 border-t pt-2 text-sm">
                      <div><div>{s.note}</div><div className="text-xs text-muted-foreground">{s.by} · {t('fleet.atHours', { n: String(s.atHours) })}</div></div>
                      <div className="text-muted-foreground">{format(new Date(s.at), 'd MMM')}</div>
                    </div>
                  ))}
                  {breakdowns.map((b) => (
                    <div key={b.id} className="flex justify-between gap-3 border-t pt-2 text-sm">
                      <div><div className="text-red-700">{b.note}</div><div className="text-xs text-muted-foreground">{b.reportedBy}{b.partName && ` · ${b.partName}`} · {t(`bstatus.${b.status}`)}</div></div>
                      <div className="text-muted-foreground">{format(new Date(b.at), 'd MMM')}</div>
                    </div>
                  ))}
                </Card>
                <Card className="gap-3 p-5">
                  <h2 className="flex items-center gap-2 font-semibold"><Fuel className="size-4" /> {t('fleet.dieselFills')}</h2>
                  {fills.length === 0 && <p className="text-sm text-muted-foreground">{t('q.none')}</p>}
                  {fills.map((f) => (
                    <div key={f.id} className="flex justify-between gap-3 border-t pt-2 text-sm">
                      <div><div>{f.litres} L · ₹{f.amount.toLocaleString('en-IN')}</div><div className="text-xs text-muted-foreground">{f.operatorName} · {t('diesel.expectedShort', { n: String(f.expectedLitres) })}</div></div>
                      <div className="text-right">
                        <div className="text-muted-foreground">{format(new Date(f.at), 'd MMM')}</div>
                        {f.flagged && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">{t('diesel.flag')}</span>}
                      </div>
                    </div>
                  ))}
                </Card>
              </div>
            </div>
          )
        }}
      </QueryState>
    </div>
  )
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className="min-w-32">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn('text-lg font-semibold', warn && 'text-red-600')}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  )
}
