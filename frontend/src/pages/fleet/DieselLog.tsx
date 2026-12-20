import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { format } from 'date-fns'
import { AlertTriangle, Droplets, IndianRupee } from 'lucide-react'
import { api } from '@/api/api'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

export function DieselLog() {
  const { t } = useT()
  const [only, setOnly] = useState<'all' | 'flagged'>('all')
  const q = useQuery({ queryKey: ['diesel'], queryFn: api.fleet.diesel })
  return (
    <div>
      <PageHeader title={t('nav.diesel')} description={t('dlog.hint')} />
      <QueryState query={q}>
        {(fills) => {
          const flagged = fills.filter((f) => f.flagged)
          const extra = flagged.reduce((s, f) => s + (f.litres - f.expectedLitres), 0)
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-3">
                <StatCard label={t('dlog.litres')} value={`${Math.round(fills.reduce((s, f) => s + f.litres, 0) * 10) / 10} L`} icon={Droplets} tone="sky" />
                <StatCard label={t('dlog.spent')} value={formatRupees(fills.reduce((s, f) => s + f.amount, 0))} icon={IndianRupee} tone="green" />
                <StatCard label={t('dlog.flagged')} value={String(flagged.length)} icon={AlertTriangle} tone="amber" hint={t('dlog.extra', { n: String(Math.round(extra)) })} />
              </div>
              <Card className="gap-0 py-0">
                <div className="border-b p-4">
                  <Tabs value={only} onValueChange={(v) => setOnly(v as typeof only)}>
                    <TabsList>
                      <TabsTrigger value="all">{t('sch.all')}</TabsTrigger>
                      <TabsTrigger value="flagged">{t('dlog.flagged')} ({flagged.length})</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('bill.date')}</TableHead>
                      <TableHead>{t('sch.machine')}</TableHead>
                      <TableHead>{t('nb.operator')}</TableHead>
                      <TableHead className="text-right">{t('diesel.litres')}</TableHead>
                      <TableHead className="text-right">{t('dlog.expected')}</TableHead>
                      <TableHead className="pr-5 text-right">{t('bill.amount')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(only === 'flagged' ? flagged : fills).map((f) => (
                      <TableRow key={f.id} className={cn(f.flagged && 'bg-amber-50/60')}>
                        <TableCell className="pl-5 text-muted-foreground">{format(new Date(f.at), 'd MMM, h:mm a')}</TableCell>
                        <TableCell className="font-medium">{f.machineName}</TableCell>
                        <TableCell>{f.operatorName}</TableCell>
                        <TableCell className={cn('text-right tabular-nums', f.flagged && 'font-semibold text-amber-700')}>{f.litres} L</TableCell>
                        <TableCell className="text-right text-muted-foreground tabular-nums">{t('dlog.expectedCell', { n: String(f.expectedLitres), h: String(f.hoursWorked) })}</TableCell>
                        <TableCell className="pr-5 text-right tabular-nums">{formatRupees(f.amount)}</TableCell>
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
