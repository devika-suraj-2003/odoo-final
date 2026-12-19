import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Gauge, HandCoins, IndianRupee, TrendingDown, Wallet } from 'lucide-react'
import { extra } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'

const TYPE_COLOR = { TRACTOR_ROTAVATOR: '#2e6f40', SEED_DRILL: '#68ba7f', HARVESTER: '#c05800', STRAW_REAPER: '#713600' }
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

export function Dashboard() {
  const { t } = useT()
  const { user } = useAuth()
  const q = useQuery({ queryKey: ['owner-dash'], queryFn: extra.dashboard.owner })
  return (
    <div>
      <PageHeader title={t('dash.hello', { name: user?.name.split(' ')[0] ?? '' })} description={t('dash.hint')} />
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
          </div>
          )
        }}
      </QueryState>
    </div>
  )
}
