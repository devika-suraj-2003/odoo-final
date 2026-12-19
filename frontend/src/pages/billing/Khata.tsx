import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { BellRing, IndianRupee, Search, TimerReset, Users } from 'lucide-react'
import { api } from '@/api/api'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { ReliabilityBadge } from '@/components/ReliabilityBadge'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

export function Khata() {
  const { t } = useT()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<'owes' | 'all'>('owes')
  const [search, setSearch] = useState('')
  const q = useQuery({ queryKey: ['khata'], queryFn: api.khata.list })
  return (
    <div>
      <PageHeader title={t('nav.billing')} description={t('khata.hint')} actions={<Button variant="outline" asChild><Link to="/reminders"><BellRing /> {t('khata.reminders')}</Link></Button>} />
      <QueryState query={q}>
        {(rows) => {
          const owing = rows.filter((r) => r.balance > 0)
          const shown = rows.filter((r) => (filter === 'all' || r.balance > 0) && (!search || r.name.toLowerCase().includes(search.toLowerCase()) || r.phone.includes(search)))
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-3">
                <StatCard label={t('khata.outstanding')} value={formatRupees(owing.reduce((s, r) => s + r.balance, 0))} icon={IndianRupee} tone="rose" />
                <StatCard label={t('khata.farmersOwing')} value={String(owing.length)} icon={Users} tone="amber" />
                <StatCard label={t('khata.over30')} value={formatRupees(owing.filter((r) => r.oldestUnpaidDays > 30).reduce((s, r) => s + r.balance, 0))} icon={TimerReset} tone="sky" />
              </div>
              <Card className="gap-0 py-0">
                <div className="flex flex-wrap items-center gap-3 border-b p-4">
                  <div className="relative min-w-56 flex-1">
                    <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('top.search')} />
                  </div>
                  <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
                    <TabsList>
                      <TabsTrigger value="owes">{t('khata.owes')}</TabsTrigger>
                      <TabsTrigger value="all">{t('khata.all')}</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('khata.farmer')}</TableHead>
                      <TableHead>{t('farmer.reliability')}</TableHead>
                      <TableHead>{t('khata.oldest')}</TableHead>
                      <TableHead className="pr-5 text-right">{t('farmer.balance')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((r) => (
                      <TableRow key={r.id} className="cursor-pointer" onClick={() => navigate(`/billing/${r.id}`)}>
                        <TableCell className="pl-5"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.villageName}</div></TableCell>
                        <TableCell><ReliabilityBadge score={r.reliabilityScore} /></TableCell>
                        <TableCell>
                          {r.balance > 0 ? <span className={cn('text-sm', r.oldestUnpaidDays > 30 ? 'font-medium text-red-600' : 'text-muted-foreground')}>{t('khata.days', { n: String(r.oldestUnpaidDays) })}</span> : <span className="text-sm text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className={cn('pr-5 text-right font-medium tabular-nums', r.balance > 0 ? 'text-red-600' : 'text-muted-foreground')}>{formatRupees(r.balance)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
