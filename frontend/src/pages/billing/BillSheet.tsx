import { forwardRef } from 'react'
import { format } from 'date-fns'
import { QRCodeSVG } from 'qrcode.react'
import { Camera } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'
import type { FarmerBill } from '@/types'

/** The bill itself: same on the office screen, the PDF and the farmer's link. */
export const BillSheet = forwardRef<HTMLDivElement, { bill: FarmerBill }>(function BillSheet({ bill }, ref) {
  const { t } = useT()
  const upi = `upi://pay?pa=${bill.upiId}&pn=${encodeURIComponent('Dharti Agri Rentals')}&am=${bill.balance}&cu=INR&tn=${encodeURIComponent(`Khata ${bill.farmer.name}`)}`
  return (
    <div ref={ref} className="rounded-xl border bg-white p-6 text-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <Logo subtitle={t('bill.subtitle')} />
        <div className="text-right text-sm">
          <div className="font-semibold">{bill.farmer.name}</div>
          <div className="text-slate-500">{bill.farmer.villageName} · {bill.farmer.phone}</div>
          <div className="text-slate-500">{format(new Date(), 'd MMM yyyy')}</div>
        </div>
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-slate-500">
            <th className="py-2 font-medium">{t('bill.date')}</th>
            <th className="py-2 font-medium">{t('bill.item')}</th>
            <th className="py-2 text-right font-medium">{t('bill.amount')}</th>
            <th className="py-2 text-right font-medium">{t('bill.balance')}</th>
          </tr>
        </thead>
        <tbody>
          {bill.entries.map((e) => (
            <tr key={e.id} className="border-b border-slate-100 align-top">
              <td className="py-2 whitespace-nowrap text-slate-500">{format(new Date(e.date), 'd MMM')}</td>
              <td className="py-2">
                {e.text}
                {e.bookingToken && <span className="ml-1.5 text-xs text-slate-400">#{e.bookingToken}</span>}
                {e.method && <span className="ml-1.5 rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">{t(`pay.${e.method}`)}</span>}
                {e.photos && e.photos.length > 0 && (
                  <div className="mt-1.5 flex gap-1.5">
                    {e.photos.map((p, i) => <img key={i} src={p} alt="" className="size-12 rounded object-cover" />)}
                    <span className="flex items-center gap-1 text-xs text-slate-400"><Camera className="size-3" /> {t('bill.proof')}</span>
                  </div>
                )}
              </td>
              <td className={cn('py-2 text-right tabular-nums whitespace-nowrap', e.amount < 0 && 'text-green-700')}>{e.amount < 0 ? `− ${formatRupees(-e.amount)}` : formatRupees(e.amount)}</td>
              <td className="py-2 text-right tabular-nums whitespace-nowrap text-slate-500">{formatRupees(e.running)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-slate-50 p-4">
        <div>
          <div className="text-sm text-slate-500">{bill.balance > 0 ? t('bill.due') : t('bill.clear')}</div>
          <div className={cn('text-3xl font-bold', bill.balance > 0 ? 'text-red-600' : 'text-green-700')}>{formatRupees(bill.balance)}</div>
          <div className="mt-1 text-xs text-slate-500">{t('nb.noGst')}</div>
        </div>
        {bill.balance > 0 && (
          <div className="flex items-center gap-3">
            <div className="text-right text-xs text-slate-500">{t('bill.scan')}<br /><span className="font-mono text-slate-700">{bill.upiId}</span></div>
            <QRCodeSVG value={upi} size={96} />
          </div>
        )}
      </div>
    </div>
  )
})
