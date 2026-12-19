import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { AlertTriangle, CalendarRange, Flame, Lightbulb } from 'lucide-react'
import { extra, type DemandCell } from '@/api/extra'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import type { MachineType } from '@/types'

const TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']
const HOURS_PER_DAY = 10

const load = (c: DemandCell) => (c.capacity ? c.hours / c.capacity : c.hours > 0 ? 2 : 0)

// Five steps from calm to overbooked. Colour plus the % number, so it reads without colour too.
function tone(pct: number) {
  if (pct === 0) return 'bg-muted/50 text-muted-foreground/60'
  if (pct < 0.5) return 'bg-green-100 text-green-900'
  if (pct < 0.8) return 'bg-green-300 text-green-950'
  if (pct < 1) return 'bg-amber-300 text-amber-950'
  if (pct < 1.2) return 'bg-orange-500 text-white'
  return 'bg-red-600 text-white'
}

export function Demand() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['demand'], queryFn: () => extra.demand(28) })
  return (
    <div>
      <PageHeader title={t('nav.demand')} description={t('demand.hint')} />
      <QueryState query={q}>{(cells) => <Heatmap cells={cells} />}</QueryState>
    </div>
  )
}

function Heatmap({ cells }: { cells: DemandCell[] }) {
  const { t } = useT()
  const [sel, setSel] = useState<DemandCell | null>(null)
  const dates = useMemo(() => [...new Set(cells.map((c) => c.date))], [cells])
  const cell = (d: string, type: MachineType) => cells.find((c) => c.date === d && c.type === type)!

  const over = cells.filter((c) => load(c) > 1)
  const overDays = new Set(over.map((c) => c.date)).size
  const busiest = dates.map((d) => ({ d, h: cells.filter((c) => c.date === d).reduce((s, c) => s + c.hours, 0) })).sort((a, b) => b.h - a.h)[0]

  // Advice per machine type: how many extra machines would clear its worst day, and over which dates.
  const advice = TYPES.map((type) => {
    const rows = over.filter((c) => c.type === type)
    if (!rows.length) return null
    const worst = rows.reduce((a, b) => (b.hours - b.capacity > a.hours - a.capacity ? b : a))
    const extra = Math.ceil((worst.hours - worst.capacity) / HOURS_PER_DAY)
    const first = rows[0].date
    const last = rows[rows.length - 1].date
    return { type, days: rows.length, extra, first, last }
  }).filter(Boolean) as { type: MachineType; days: number; extra: number; first: string; last: string }[]

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t('demand.overDays')} value={overDays} icon={AlertTriangle} tone="rose" hint={t('demand.overDaysHint')} />
        <StatCard label={t('demand.busiest')} value={busiest ? format(parseISO(busiest.d), 'EEE d MMM') : '-'} icon={Flame} tone="amber" hint={busiest ? t('demand.hoursBooked', { h: String(Math.round(busiest.h)) }) : undefined} />
        <StatCard label={t('demand.window')} value={`${format(parseISO(dates[0]), 'd MMM')} – ${format(parseISO(dates[dates.length - 1]), 'd MMM')}`} icon={CalendarRange} tone="green" />
      </div>

      <Card className="gap-0 overflow-x-auto p-4">
        <table className="w-full border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card" />
              {dates.map((d) => {
                const dt = parseISO(d)
                return (
                  <th key={d} className={cn('min-w-9 pb-1 text-center font-normal text-muted-foreground', dt.getDay() === 0 && 'text-red-400')}>
                    <div>{format(dt, 'EEEEE')}</div>
                    <div className="font-medium text-foreground">{format(dt, 'd')}</div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {TYPES.map((type) => (
              <tr key={type}>
                <th className="sticky left-0 z-10 bg-card pr-2 text-left font-medium whitespace-nowrap">
                  <span className="flex items-center gap-2"><MachineIcon type={type} className="size-5" /> {t(`machine.${type}`)}</span>
                </th>
                {dates.map((d) => {
                  const c = cell(d, type)
                  const pct = load(c)
                  return (
                    <td key={d} className="p-0">
                      <button type="button" onClick={() => setSel(c)} title={`${c.hours} / ${c.capacity} h`}
                        className={cn('grid h-9 w-full min-w-9 place-items-center rounded-md font-mono text-[11px] tabular-nums transition-transform hover:scale-110', tone(pct), sel === c && 'ring-2 ring-foreground ring-offset-1')}>
                        {pct ? `${Math.round(pct * 100)}` : ''}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>{t('demand.legend')}</span>
          {[0.3, 0.6, 0.9, 1.1, 1.3].map((p, i) => (
            <span key={p} className="flex items-center gap-1"><span className={cn('size-3.5 rounded', tone(p))} /> {['<50%', '50–80%', '80–100%', '100–120%', '>120%'][i]}</span>
          ))}
        </div>
        {sel && (
          <div className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
            <span className="font-medium">{t(`machine.${sel.type}`)} · {format(parseISO(sel.date), 'EEEE d MMM')}: </span>
            {t('demand.cell', { h: String(sel.hours), cap: String(sel.capacity), n: String(sel.capacity / HOURS_PER_DAY) })}
            {sel.waitingRain > 0 && ` ${t('demand.rainWaiting', { n: String(sel.waitingRain) })}`}
          </div>
        )}
      </Card>

      <Card className="gap-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><Lightbulb className="size-4 text-amber-500" /> {t('demand.adviceTitle')}</h2>
        {advice.length === 0 && <p className="text-sm text-muted-foreground">{t('demand.allGood')}</p>}
        {advice.map((a) => (
          <div key={a.type} className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <MachineIcon type={a.type} className="mt-0.5 size-6" />
            <div>
              <div className="font-medium">{t('demand.adviceLine', { machine: t(`machine.${a.type}`), days: String(a.days), from: format(parseISO(a.first), 'd MMM'), to: format(parseISO(a.last), 'd MMM') })}</div>
              <div className="text-muted-foreground">{t('demand.adviceDo', { n: String(a.extra) })}</div>
            </div>
          </div>
        ))}
      </Card>
    </div>
  )
}
