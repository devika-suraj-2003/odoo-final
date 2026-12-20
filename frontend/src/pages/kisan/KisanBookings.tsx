import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { differenceInMinutes, format, parseISO } from 'date-fns'
import { toast } from 'sonner'
import { PlusCircle } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi } from '@/api/farmerApi'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { formatMinutes } from '@/lib/duration'
import type { Id } from '@/types'

const CANCELLABLE = ['REQUESTED', 'WAITING_RAIN', 'CONFIRMED']

export function KisanBookings() {
  const { t } = useT()
  const qc = useQueryClient()
  const [asking, setAsking] = useState<Id | null>(null)
  const q = useQuery({ queryKey: ['kisan-bookings'], queryFn: farmerApi.bookings, refetchInterval: 30_000 })
  const cancel = useMutation({
    mutationFn: farmerApi.cancel,
    onSuccess: (b) => { setAsking(null); qc.invalidateQueries({ queryKey: ['kisan-bookings'] }); toast.success(t('kisan.cancelled', { token: String(b.token) })) },
    onError: (err) => toast.error(toApiError(err).error),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader title={t('kisan.myBookings')} description={t('kisan.myBookingsSub')} />
        <Button asChild><Link to="/kisan/book"><PlusCircle /> {t('kisan.bookCta')}</Link></Button>
      </div>
      <Card className="gap-0 overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-medium">{t('kisan.token')}</th>
              <th className="px-3 py-3 font-medium">{t('kisan.machine')}</th>
              <th className="px-3 py-3 font-medium">{t('kisan.when')}</th>
              <th className="px-3 py-3 font-medium">{t('kisan.field')}</th>
              <th className="px-3 py-3 font-medium">{t('kisan.operatorCol')}</th>
              <th className="px-3 py-3 font-medium">{t('prof.timeUsed')}</th>
              <th className="px-3 py-3 text-right font-medium">{t('kisan.amount')}</th>
              <th className="px-3 py-3 font-medium">{t('kisan.status')}</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {q.isLoading && <tr><td colSpan={9} className="px-4 py-6 text-muted-foreground">…</td></tr>}
            {q.data?.length === 0 && <tr><td colSpan={9} className="px-4 py-6 text-muted-foreground">{t('kisan.noBookings')}</td></tr>}
            {q.data?.map((b) => (
              <tr key={b.id} className="border-b last:border-0">
                <td className="px-3 py-3 font-mono font-semibold text-primary">
                  #{b.token}
                  {b.tokenPosition != null && <div className="font-sans text-xs font-medium whitespace-nowrap text-amber-700">{t('kisan.inLine', { n: String(b.tokenPosition) })}</div>}
                </td>
                <td className="px-3 py-3"><span className="flex items-center gap-2 font-medium whitespace-nowrap"><MachineIcon type={b.machineType} className="size-7" /> {t(`machine.${b.machineType}`)}</span></td>
                <td className="px-3 py-3 whitespace-nowrap">{b.start ? <><div>{format(parseISO(b.start), 'EEE d MMM yyyy')}</div><div className="text-xs text-muted-foreground">{format(parseISO(b.start), 'h:mm a')}</div></> : t('kisan.noTimeYet')}</td>
                <td className="min-w-36 px-3 py-3"><div>{b.fieldName}</div><div className="text-xs text-muted-foreground">{b.villageName}</div></td>
                <td className="px-3 py-3">{b.operatorName && b.operatorName !== '—' ? b.operatorName : '-'}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {b.startedAt ? (
                    <>
                      <div className="font-semibold tabular-nums">{formatMinutes(differenceInMinutes(b.finishedAt ? parseISO(b.finishedAt) : new Date(), parseISO(b.startedAt)), t)}</div>
                      <div className="text-xs text-muted-foreground">{format(parseISO(b.startedAt), 'h:mm a')} → {b.finishedAt ? format(parseISO(b.finishedAt), 'h:mm a') : t('prof.running')}</div>
                    </>
                  ) : <span className="text-muted-foreground">-</span>}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{formatRupees(Math.round(b.rate * Number(b.estQty)))}</td>
                <td className="px-3 py-3"><StatusBadge status={b.status} /></td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                  {CANCELLABLE.includes(b.status) && (asking === b.id ? (
                    <span className="flex justify-end gap-1">
                      <Button size="sm" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate(String(b.id))}>{t('kisan.cancelYes')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>{t('kisan.cancelNo')}</Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => setAsking(b.id)}>{t('kisan.cancel')}</Button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
