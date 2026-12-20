import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { FileDown, Gauge, HandCoins, IndianRupee, MessageCircle, TrendingDown, Wallet } from 'lucide-react'
import { extra, type DashPeriod, type OwnerDash } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

const TYPE_COLOR = { TRACTOR_ROTAVATOR: '#2e6f40', TRACTOR: '#4a8f5c', SEED_DRILL: '#68ba7f', HARVESTER: '#c05800', STRAW_REAPER: '#713600' }
// Axis label: ₹750, ₹1.5k, ₹12k, ₹1.2L
const short = (n: number) => {
  if (n >= 100000) return `₹${+(n / 100000).toFixed(1)}L`
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`
  return `₹${n}`
}

// Round the chart top up to 1, 2, 2.5 or 5 times a power of ten, so the 4 steps are even
function niceTicks(max: number) {
  if (max <= 0) return [0, 250, 500, 750, 1000]
  const raw = max / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= raw) ?? 10 * pow
  return [0, 1, 2, 3, 4].map((i) => i * step)
}

const PERIODS: DashPeriod[] = ['today', 'week', 'season']

/** Indian grouping in plain text for WhatsApp: Rs 1,20,000 */
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-IN')}`

/** Short summary of the chosen period, ready to send on WhatsApp */
export function shareText(d: OwnerDash, t: (key: string, vars?: Record<string, string>) => string, today: string) {
  const villages = [...d.duesByVillage].sort((a, b) => b.amount - a.amount).slice(0, 3)
  const ms = [...d.allMachines].sort((a, b) => b.pct - a.pct)
  const busiest = ms[0]
  const idlest = ms[ms.length - 1]
  const lines = [
    `*${t('share.title', { period: t(`share.period.${d.period}`) })}*`,
    today,
    '',
    `${t('share.income')}: ${rs(d.income)}`,
    `${t('share.cost')}: ${rs(d.cost)}`,
    `${t('share.profit')}: ${rs(d.profit)}`,
    `${t('share.dues')}: ${rs(d.outstanding)}`,
  ]
  if (villages.length) {
    lines.push('', `${t('share.topVillages')}:`)
    villages.forEach((v, i) => lines.push(`${i + 1}. ${v.villageName}: ${rs(v.amount)}`))
  }
  if (busiest) lines.push('', `${t('share.busiest')}: ${busiest.name} (${busiest.pct}%)`)
  if (idlest && idlest !== busiest) lines.push(`${t('share.idlest')}: ${idlest.name} (${idlest.pct}%)`)
  return lines.join('\n')
}

export function Dashboard() {
  const { t } = useT()
  const { user } = useAuth()
  const [period, setPeriod] = useState<DashPeriod>('season')
  const q = useQuery({ queryKey: ['owner-dash', period], queryFn: () => extra.dashboard.owner(period) })
  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

  // Share as PDF: the browser's print dialog, with print CSS for a clean A4 page (index.css, @media print)
  const sharePdf = () => window.print()
  // Share on WhatsApp: the summary as text; WhatsApp lets the owner pick the chat
  const shareWhatsApp = () => {
    if (!q.data) return
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText(q.data, t, today))}`, '_blank', 'noopener')
  }

  return (
    <div className="owner-report">
      {/* Only on paper */}
      <div className="print-only mb-4 border-b pb-3">
        <div className="text-xl font-semibold">{t('share.title', { period: t(`share.period.${period}`) })}</div>
        <div className="text-sm text-muted-foreground">{today}</div>
      </div>
      <PageHeader
        title={t('dash.hello', { name: user?.name.split(' ')[0] ?? '' })}
        description={t('dash.hint')}
        actions={
          <div data-print-hide className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={t('share.periodLabel')} className="flex rounded-lg border bg-card p-0.5">
              {PERIODS.map((p) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                  className={cn('rounded-md px-3 py-1.5 text-sm font-medium transition-colors', period === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                  {t(`share.period.${p}`)}
                </button>
              ))}
            </div>
            <Button variant="outline" onClick={sharePdf} disabled={!q.data}><FileDown /> {t('share.pdf')}</Button>
            <Button onClick={shareWhatsApp} disabled={!q.data} className="bg-[#1f7a4d] hover:bg-[#1a6942]"><MessageCircle /> {t('share.whatsapp')}</Button>
          </div>
        }
      />
      <QueryState query={q}>
        {(d) => {
          const revTicks = niceTicks(Math.max(0, ...d.days.map((x) => x.revenue)))
          return (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label={t('dash.revenue')} value={formatRupees(d.revenueMonth)} icon={IndianRupee} tone="green" />
              <StatCard label={t('khata.outstanding')} value={formatRupees(d.outstanding)} icon={Wallet} tone="rose" />
              <StatCard label={t('dash.utilisation')} value={`${d.utilisation}%`} icon={Gauge} tone="sky" hint={t('dash.utilHint')} />
              <StatCard label={t('dash.emi')} value={formatRupees(d.emiThisMonth)} icon={HandCoins} tone="amber" />
            </div>

            {/* The chosen period: income, running cost, profit and how it was paid */}
            <Card className="gap-0 p-0 sm:flex-row">
              {[
                { label: t('share.income'), value: d.income, cls: 'text-foreground' },
                { label: t('share.cost'), value: d.cost, cls: 'text-foreground' },
                { label: t('share.profit'), value: d.profit, cls: d.profit >= 0 ? 'text-green-700' : 'text-red-600' },
              ].map((x, i) => (
                <div key={x.label} className={cn('flex-1 p-5', i > 0 && 'border-t sm:border-t-0 sm:border-l')}>
                  <div className="text-sm text-muted-foreground">{x.label} · {t(`share.period.${d.period}`)}</div>
                  <div className={cn('mt-1 text-2xl font-semibold tabular-nums', x.cls)}>{formatRupees(x.value)}</div>
                </div>
              ))}
              <div className="flex-1 border-t p-5 text-sm sm:border-t-0 sm:border-l">
                <div className="text-muted-foreground">{t('share.split')}</div>
                <div className="mt-1.5 space-y-0.5 tabular-nums">
                  <div className="flex justify-between"><span>{t('share.cash')}</span><span>{formatRupees(d.split.cash)}</span></div>
                  <div className="flex justify-between"><span>UPI</span><span>{formatRupees(d.split.upi)}</span></div>
                  <div className="flex justify-between"><span>{t('share.credit')}</span><span>{formatRupees(d.split.credit)}</span></div>
                </div>
              </div>
            </Card>

            {/* Lost demand card */}
            <Card className="flex-row flex-wrap items-center gap-5 border-amber-200 bg-gradient-to-r from-amber-50 to-white p-5">
              <span className="grid size-12 place-items-center rounded-xl bg-amber-100 text-amber-700"><TrendingDown className="size-6" /></span>
              <div className="min-w-64 flex-1">
                <div className="text-sm font-medium text-amber-800">{t('dash.lostTitle')}</div>
                <div className="mt-0.5 text-lg font-semibold">{d.lostDemand.acres !== undefined ? t('dash.lostBody', { farmers: String(d.lostDemand.farmers), machine: t(`machine.${d.lostDemand.type}`), acres: String(d.lostDemand.acres), amount: formatRupees(d.lostDemand.amount) }) : t('dash.lostBodyShort', { farmers: String(d.lostDemand.farmers), machine: t(`machine.${d.lostDemand.type}`), amount: formatRupees(d.lostDemand.amount) })}</div>
                {d.lostDemand.paybackDays !== null && <div className="text-sm text-muted-foreground">{t('dash.lostPayback', { machine: t(`machine.${d.lostDemand.type}`), days: String(d.lostDemand.paybackDays) })}</div>}
              </div>
              <Button variant="outline" asChild><Link to="/requests">{t('dash.seeRequests')}</Link></Button>
            </Card>

            <div className="grid gap-5 lg:grid-cols-3">
              <Card className="gap-3 p-5 lg:col-span-2">
                <h2 className="font-semibold">{t('dash.revenue14')}</h2>
                <div className="h-64">
                  <ResponsiveContainer>
                    <AreaChart data={d.days} margin={{ left: -10, right: 8, top: 8 }}>
                      <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2e6f40" stopOpacity={0.3} /><stop offset="100%" stopColor="#2e6f40" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid vertical={false} stroke="#e5efe8" />
                      <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} interval={1} />
                      <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={short} ticks={revTicks} domain={[0, revTicks[4]]} interval={0} width={56} />
                      <Tooltip formatter={(v) => formatRupees(Number(v))} />
                      <Area type="monotone" dataKey="revenue" name={t('dash.revenueShort')} stroke="#2e6f40" strokeWidth={2} fill="url(#rev)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card className="gap-3 p-5">
                <h2 className="font-semibold">{t('dash.byMachine')}</h2>
                <div className="h-64">
                  <ResponsiveContainer>
                    <BarChart data={d.byType.map((x) => ({ ...x, label: t(`machine.${x.type}`) }))} layout="vertical" margin={{ left: 10, right: 16 }}>
                      <XAxis type="number" hide />
                      <YAxis type="category" dataKey="label" width={110} tickLine={false} axisLine={false} fontSize={12} />
                      <Tooltip formatter={(v) => formatRupees(Number(v))} />
                      <Bar dataKey="revenue" name={t('dash.revenueShort')} radius={[0, 6, 6, 0]}>{d.byType.map((x) => <Cell key={x.type} fill={TYPE_COLOR[x.type]} />)}</Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              <Card className="gap-3 p-5 lg:col-span-2">
                <h2 className="font-semibold">{t('dash.machineUse')}</h2>
                <div style={{ height: Math.max(160, d.machines.length * 28 + 24) }}>
                  <ResponsiveContainer>
                    <BarChart data={d.machines.map((m) => ({ ...m, label: `${m.name} · ${m.pct}%` }))} layout="vertical" margin={{ left: 4, right: 16 }}>
                      <CartesianGrid horizontal={false} stroke="#e5efe8" />
                      <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" tickLine={false} axisLine={false} fontSize={12} />
                      <YAxis type="category" dataKey="label" width={210} tickLine={false} axisLine={false} fontSize={12} interval={0} />
                      <Tooltip formatter={(v) => `${v}%`} />
                      <Bar dataKey="pct" name={t('dash.busy')} radius={[0, 4, 4, 0]} minPointSize={2} barSize={16}>
                        {d.machines.map((m, i) => <Cell key={i} fill={m.pct < 30 ? '#b42318' : m.pct < 60 ? '#c05800' : '#2e6f40'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card className="gap-3 p-5">
                <h2 className="font-semibold">{t('dash.topDebtors')}</h2>
                {d.topDebtors.map((x) => (
                  <div key={x.name} className="flex justify-between border-t pt-2 text-sm"><span>{x.name}</span><span className="font-medium text-red-600 tabular-nums">{formatRupees(x.amount)}</span></div>
                ))}
                <Button variant="outline" size="sm" asChild className="mt-auto"><Link to="/khata">{t('nav.billing')}</Link></Button>
              </Card>
            </div>

            <Card className="gap-3 p-5">
              <h2 className="font-semibold">{t('share.duesByVillage')}</h2>
              {d.duesByVillage.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('share.noDues')}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-muted-foreground"><th className="py-1.5 font-medium">{t('share.village')}</th><th className="py-1.5 text-right font-medium">{t('share.owed')}</th></tr></thead>
                  <tbody>
                    {[...d.duesByVillage].sort((a, b) => b.amount - a.amount).map((v) => (
                      <tr key={v.villageId ?? v.villageName} className="border-t"><td className="py-1.5">{v.villageName}</td><td className="py-1.5 text-right font-medium text-red-600 tabular-nums">{formatRupees(v.amount)}</td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t font-semibold"><td className="py-1.5">{t('share.total')}</td><td className="py-1.5 text-right tabular-nums">{formatRupees(d.duesByVillage.reduce((s, v) => s + v.amount, 0))}</td></tr></tfoot>
                </table>
              )}
            </Card>
          </div>
          )
        }}
      </QueryState>
    </div>
  )
}
