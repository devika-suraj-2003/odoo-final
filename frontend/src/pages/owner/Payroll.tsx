import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CheckCircle2 } from 'lucide-react'
import { extra } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'

export function Payroll() {
  const { t } = useT()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['payroll'], queryFn: extra.payroll.week })
  const pay = useMutation({ mutationFn: extra.payroll.pay, onSuccess: () => { qc.invalidateQueries({ queryKey: ['payroll'] }); toast.success(t('payroll.paidToast')) } })
  return (
    <div>
      <PageHeader title={t('nav.payroll')} description={t('payroll.hint')} />
      <QueryState query={q}>
        {(rows) => (
          <Card className="gap-0 py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('nb.operator')}</TableHead>
                  <TableHead className="text-right">{t('payroll.hours')}</TableHead>
                  <TableHead className="text-right">{t('payroll.stuck')}</TableHead>
                  <TableHead className="text-right">{t('payroll.rate')}</TableHead>
                  <TableHead className="text-right">{t('bill.amount')}</TableHead>
                  <TableHead className="pr-5 text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.operatorId}>
                    <TableCell className="pl-5 font-medium">{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.hours}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">{r.stuckMinutes ? `${r.stuckMinutes} ${t('op.min')}` : '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRupees(r.rate)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatRupees(r.amount)}</TableCell>
                    <TableCell className="pr-5 text-right">
                      {r.paid ? <span className="inline-flex items-center gap-1 text-sm font-medium text-green-700"><CheckCircle2 className="size-4" /> {t('payroll.paid')}</span>
                        : <Button size="sm" variant="outline" onClick={() => pay.mutate(r.operatorId)}>{t('payroll.markPaid')}</Button>}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40 font-semibold">
                  <TableCell className="pl-5">{t('payroll.total')}</TableCell>
                  <TableCell className="text-right tabular-nums">{rows.reduce((s, r) => s + r.hours, 0)}</TableCell>
                  <TableCell /><TableCell />
                  <TableCell className="text-right tabular-nums">{formatRupees(rows.reduce((s, r) => s + r.amount, 0))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </Card>
        )}
      </QueryState>
    </div>
  )
}
