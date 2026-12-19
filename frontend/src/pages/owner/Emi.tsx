import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { differenceInCalendarDays, format } from 'date-fns'
import { toast } from 'sonner'
import { CheckCircle2 } from 'lucide-react'
import { extra, type Subsidy } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

const STEPS: Subsidy['status'][] = ['APPLIED', 'VERIFIED', 'SANCTIONED', 'RECEIVED']

export function Emi() {
  const { t } = useT()
  const qc = useQueryClient()
  const loans = useQuery({ queryKey: ['loans'], queryFn: extra.finance.loans })
  const subs = useQuery({ queryKey: ['subsidies'], queryFn: extra.finance.subsidies })
  const pay = useMutation({ mutationFn: extra.finance.payEmi, onSuccess: () => { qc.invalidateQueries({ queryKey: ['loans'] }); toast.success(t('emi.paid')) } })
  return (
    <div>
      <PageHeader title={t('nav.emi')} description={t('emi.hint')} />
      <h2 className="mb-3 font-semibold">{t('emi.loans')}</h2>
      <QueryState query={loans}>
        {(list) => (
          <div className="mb-8 grid gap-4 lg:grid-cols-3">
            {list.map((l) => {
              const days = differenceInCalendarDays(new Date(l.nextDue), new Date())
              return (
                <Card key={l.id} className="gap-3 p-5">
                  <div><div className="font-semibold">{l.machine}</div><div className="text-sm text-muted-foreground">{l.lender}</div></div>
                  <div className="text-3xl font-bold">{formatRupees(l.emi)}<span className="text-sm font-normal text-muted-foreground"> / {t('emi.month')}</span></div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>{t('emi.progress', { paid: String(l.paidMonths), total: String(l.months) })}</span><span>{formatRupees(l.principal)}</span></div>
                    <Progress value={(l.paidMonths / l.months) * 100} className="h-1.5" />
                  </div>
                  <div className={cn('text-sm', days <= 3 ? 'font-medium text-red-600' : 'text-muted-foreground')}>{t('emi.nextDue', { date: format(new Date(l.nextDue), 'd MMM'), n: String(days) })}</div>
                  <Button variant="outline" onClick={() => pay.mutate(l.id)} disabled={pay.isPending}><CheckCircle2 /> {t('emi.markPaid')}</Button>
                </Card>
              )
            })}
          </div>
        )}
      </QueryState>
      <h2 className="mb-3 font-semibold">{t('emi.subsidies')}</h2>
      <QueryState query={subs}>
        {(list) => (
          <Card className="gap-0 divide-y py-0">
            {list.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-5 px-5 py-4">
                <div className="min-w-56 flex-1"><div className="font-medium">{s.scheme}</div><div className="text-sm text-muted-foreground">{s.machine} · {formatRupees(s.amount)}</div></div>
                <div className="flex items-center gap-1">
                  {STEPS.map((st, i) => {
                    const done = STEPS.indexOf(s.status) >= i
                    return (
                      <div key={st} className="flex items-center gap-1">
                        <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', done ? 'bg-green-600 text-white' : 'bg-muted text-muted-foreground')}>{t(`emi.s.${st}`)}</span>
                        {i < STEPS.length - 1 && <span className={cn('h-0.5 w-4', done ? 'bg-green-600' : 'bg-border')} />}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </Card>
        )}
      </QueryState>
    </div>
  )
}
