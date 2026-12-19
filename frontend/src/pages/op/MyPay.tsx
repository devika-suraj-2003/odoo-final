import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { api } from '@/api/api'
import { QueryState } from '@/components/QueryState'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'

export function MyPay() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['op-pay'], queryFn: api.op.pay })
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold lg:text-2xl">{t('nav.myPay')}</h1>
      <QueryState query={q}>
        {(p) => {
          const max = Math.max(...p.days.map((d) => d.hours), 1)
          return (
            <>
              <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-stretch lg:gap-6 lg:space-y-0">
              <div className="rounded-xl bg-brand-dark p-5 text-white lg:p-7">
                <div className="text-sm opacity-80">{t('pay.thisWeek')}</div>
                <div className="mt-1 text-4xl font-bold">{formatRupees(p.amount)}</div>
                <div className="mt-1 text-sm opacity-90">{t('pay.calc', { hours: String(p.totalHours), rate: formatRupees(p.hourlyPay) })}</div>
                <div className="mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-xs">{t('pay.payDay', { day: format(new Date(p.payDay), 'EEEE d MMM') })}</div>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h2 className="mb-4 font-semibold">{t('pay.hoursByDay')}</h2>
                <div className="flex h-40 items-end gap-2 lg:h-52 lg:gap-4">
                  {p.days.map((d) => (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-xs font-medium tabular-nums">{d.hours}</span>
                      <div className="w-full rounded-t-md bg-primary" style={{ height: `${Math.round((d.hours / max) * 110)}px` }} />
                      <span className="text-xs text-muted-foreground">{format(new Date(d.date), 'EEE')}</span>
                    </div>
                  ))}
                </div>
              </div>
              </div>
              <p className="text-center text-xs text-muted-foreground lg:text-left">{t('pay.note')}</p>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
