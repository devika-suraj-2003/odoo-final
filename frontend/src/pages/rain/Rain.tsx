import type { Id } from '@/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { CloudRain, Loader2, Sparkles } from 'lucide-react'
import { api } from '@/api/api'
import { extra } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { RAIN_THRESHOLD_MM } from '@/lib/booking'
import { cn } from '@/lib/utils'

export function Rain() {
  const { t } = useT()
  const qc = useQueryClient()
  const totals = useQuery({ queryKey: ['rain'], queryFn: api.rain.totals })
  const waiting = useQuery({ queryKey: ['rain-waiting'], queryFn: extra.rain.waiting })
  const log = useQuery({ queryKey: ['rain-log'], queryFn: extra.rain.log })
  const [district, setDistrict] = useState<Id>(2)
  const [mm, setMm] = useState(20)
  const record = useMutation({
    mutationFn: () => extra.rain.record(district, mm),
    onSuccess: (r) => {
      ['rain', 'rain-waiting', 'rain-log', 'bookings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
      if (r.confirmed.length) toast.success(t('rain.confirmedToast', { n: String(r.confirmed.length), tokens: r.confirmed.map((x) => `#${x}`).join(', ') }))
      else toast.success(t('rain.saved', { total: String(r.total) }))
    },
  })
  const name = (id: Id) => totals.data?.find((r) => r.districtId === id)?.districtName ?? ''
  const cur = totals.data?.find((r) => r.districtId === district)?.mm ?? 0
  const after = cur + mm
  const waitN = waiting.data?.find((w) => w.districtId === district)?.count ?? 0
  const willCross = cur < RAIN_THRESHOLD_MM && after >= RAIN_THRESHOLD_MM

  return (
    <div>
      <PageHeader title={t('nav.rain')} description={t('rain.hint', { mm: String(RAIN_THRESHOLD_MM) })} />
      <QueryState query={totals}>
        {(list) => (
          <div className="grid gap-5 lg:grid-cols-[1fr_400px]">
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                {list.map((r) => {
                  const pct = Math.min(100, (r.mm / RAIN_THRESHOLD_MM) * 100)
                  const w = waiting.data?.find((x) => x.districtId === r.districtId)?.count ?? 0
                  return (
                    <Card key={r.districtId} className="gap-3 p-5">
                      <div className="flex items-center justify-between"><h2 className="font-semibold">{r.districtName}</h2>{r.mm >= RAIN_THRESHOLD_MM && <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">{t('rain.ready')}</span>}</div>
                      <div className="flex items-end gap-4">
                        {/* rain gauge tube */}
                        <div className="relative h-36 w-10 overflow-hidden rounded-b-xl rounded-t-md border-2 border-sky-200 bg-sky-50">
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-sky-600 to-sky-400 transition-all duration-700" style={{ height: `${pct}%` }} />
                        </div>
                        <div>
                          <div className="text-4xl font-bold tabular-nums">{r.mm}<span className="text-lg font-medium text-muted-foreground"> mm</span></div>
                          <div className="text-sm text-muted-foreground">{r.mm >= RAIN_THRESHOLD_MM ? t('rain.sowNow') : t('rain.needMore', { n: String(RAIN_THRESHOLD_MM - r.mm) })}</div>
                          <div className="mt-2 text-sm font-medium text-sky-700">{t('rain.waitingN', { n: String(w) })}</div>
                        </div>
                      </div>
                    </Card>
                  )
                })}
              </div>
              <Card className="gap-0 py-0">
                <div className="border-b px-5 py-3 font-semibold">{t('rain.log')}</div>
                <QueryState query={log}>
                  {(entries) => (
                    <div className="divide-y">
                      {entries.map((e) => (
                        <div key={e.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                          <CloudRain className="size-4 text-sky-600" />
                          <span className="flex-1">{name(e.districtId)} · <b>+{e.mm} mm</b></span>
                          <span className="text-muted-foreground">{e.by && `${e.by} · `}{format(new Date(e.at), 'd MMM, h:mm a')}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </QueryState>
              </Card>
            </div>

            {/* Rain simulator */}
            <Card className="h-fit gap-4 border-sky-200 p-5 lg:sticky lg:top-20">
              <div className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-sky-600" /> {t('rain.simTitle')}</div>
              <p className="text-sm text-muted-foreground">{t('rain.simHint')}</p>
              <div className="grid grid-cols-2 gap-2">
                {list.map((r) => (
                  <button key={r.districtId} type="button" aria-pressed={district === r.districtId} onClick={() => setDistrict(r.districtId)} className={cn('rounded-lg border py-2 text-sm', district === r.districtId ? 'border-sky-500 bg-sky-50 font-medium' : 'hover:bg-muted/50')}>{r.districtName}</button>
                ))}
              </div>
              <div>
                <div className="mb-1 flex justify-between text-sm"><span>{t('rain.newRain')}</span><span className="font-semibold">+{mm} mm</span></div>
                <input type="range" min={1} max={60} value={mm} onChange={(e) => setMm(Number(e.target.value))} className="w-full accent-sky-600" aria-label={t('rain.newRain')} />
              </div>
              <div className={cn('rounded-lg p-3 text-sm', willCross ? 'bg-green-50 text-green-900' : 'bg-muted/60')}>
                <div className="font-medium">{cur} mm → {after} mm</div>
                <div className="mt-0.5">{willCross ? t('rain.willConfirm', { n: String(waitN) }) : after >= RAIN_THRESHOLD_MM ? t('rain.alreadyOver') : t('rain.stillShort', { n: String(RAIN_THRESHOLD_MM - after) })}</div>
              </div>
              <Button onClick={() => record.mutate()} disabled={record.isPending}>{record.isPending ? <Loader2 className="animate-spin" /> : <CloudRain />} {t('rain.record')}</Button>
            </Card>
          </div>
        )}
      </QueryState>
    </div>
  )
}
