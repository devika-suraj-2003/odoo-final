import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { addDays, format } from 'date-fns'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, BellRing, Download, Link2, Loader2, MessageCircle, Plus } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/I18nProvider'
import { reminderMessage, whatsappLink } from '@/lib/booking'
import { formatRupees } from '@/lib/units'
import { cn, toId } from '@/lib/utils'
import type { FarmerBill, PayMethod } from '@/types'
import { BillSheet } from './BillSheet'

export function FarmerBillPage() {
  const { t } = useT()
  const id = toId(useParams().farmerId)!
  const q = useQuery({ queryKey: ['bill', id], queryFn: () => api.khata.bill(id) })
  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/khata" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> {t('nav.billing')}</Link>
      <QueryState query={q}>{(bill) => <Bill bill={bill} />}</QueryState>
    </div>
  )
}

function Bill({ bill }: { bill: FarmerBill }) {
  const { t } = useT()
  const qc = useQueryClient()
  const sheet = useRef<HTMLDivElement>(null)
  const [paying, setPaying] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const link = `${location.origin}/bill/${bill.billToken}`
  const msg = reminderMessage({ lang: bill.farmer.language, name: bill.farmer.name, amount: formatRupees(bill.balance), link })
  const remind = useMutation({
    mutationFn: () => api.khata.remind([bill.farmer.id]),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['khata'] }); if (r.sent) toast.success(t('rem.sentOne')); else toast.info(t('rem.tooSoon')) },
  })

  const pdf = async () => {
    setPdfBusy(true)
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
      const canvas = await html2canvas(sheet.current!, { scale: 2, backgroundColor: '#ffffff' })
      const doc = new jsPDF({ unit: 'pt', format: 'a4' })
      const w = doc.internal.pageSize.getWidth() - 48
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 24, 24, w, (canvas.height * w) / canvas.width)
      doc.save(`Dharti-bill-${bill.farmer.name.replace(/\s+/g, '-')}.pdf`)
    } catch (e) {
      toast.error(String(e))
    } finally {
      setPdfBusy(false)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">{bill.farmer.name}</h1>
        <Button variant="outline" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success(t('bill.linkCopied')))}><Link2 /> {t('bill.copyLink')}</Button>
        <Button variant="outline" onClick={pdf} disabled={pdfBusy}>{pdfBusy ? <Loader2 className="animate-spin" /> : <Download />} PDF</Button>
        {bill.balance > 0 && (
          <>
            <Button variant="outline" onClick={() => remind.mutate()} disabled={remind.isPending}><BellRing /> {t('bill.remind')}</Button>
            <Button variant="outline" className="text-[#128C7E]" asChild><a href={whatsappLink(bill.farmer.phone, msg)} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>
            <Button onClick={() => setPaying(true)}><Plus /> {t('bill.recordPayment')}</Button>
          </>
        )}
      </div>
      <BillSheet ref={sheet} bill={bill} />
      <PayDialog open={paying} onOpenChange={setPaying} bill={bill} />
    </>
  )
}

function PayDialog({ open, onOpenChange, bill }: { open: boolean; onOpenChange: (o: boolean) => void; bill: FarmerBill }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PayMethod>('CASH')
  const [note, setNote] = useState('')
  const [mandiDate, setMandiDate] = useState(() => format(addDays(new Date(), 30), 'yyyy-MM-dd'))
  const [error, setError] = useState<string | null>(null)
  const pay = useMutation({
    mutationFn: () => api.khata.pay(bill.farmer.id, mandi ? { amount: 0, method, note, expectedMandiDate: new Date(`${mandiDate}T00:00:00`).toISOString() } : { amount: Number(amount), method, note }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bill', bill.farmer.id] })
      qc.invalidateQueries({ queryKey: ['khata'] })
      qc.invalidateQueries({ queryKey: ['farmers'] })
      toast.success(mandi ? t('bill.mandiSaved', { date: format(new Date(mandiDate), 'd MMM') }) : t('bill.paid', { amount: formatRupees(Number(amount)) }))
      onOpenChange(false)
      setAmount(''); setNote('')
    },
    onError: (e) => setError(toApiError(e).error),
  })
  const mandi = method === 'AFTER_MANDI'
  const submit = () => {
    const n = Number(amount)
    if (mandi) { if (!mandiDate) return setError(t('bill.errMandiDate')); setError(null); return pay.mutate() }
    if (!(n > 0)) return setError(t('bill.errAmount'))
    if (n > bill.balance) return setError(t('bill.errTooMuch', { amount: formatRupees(bill.balance) }))
    setError(null)
    pay.mutate()
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('bill.recordPayment')}</DialogTitle>
          <DialogDescription>{t('bill.payHint', { amount: formatRupees(bill.balance) })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {mandi ? (
            <FormField label={t('bill.mandiDate')} htmlFor="pay-mandi" error={error ?? undefined} hint={t('bill.mandiHint')}>
              <Input id="pay-mandi" type="date" value={mandiDate} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setMandiDate(e.target.value)} />
            </FormField>
          ) : (
          <FormField label={t('bill.amountLabel')} htmlFor="pay-amt" error={error ?? undefined}>
            <div className="flex gap-2">
              <Input id="pay-amt" type="number" inputMode="numeric" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!error} className="text-lg" />
              <Button type="button" variant="outline" onClick={() => setAmount(String(bill.balance))}>{t('bill.full')}</Button>
            </div>
          </FormField>
          )}
          <div className="grid grid-cols-3 gap-2">
            {(['CASH', 'UPI', 'AFTER_MANDI'] as PayMethod[]).map((m) => (
              <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={cn('rounded-lg border py-2.5 text-sm', method === m ? 'border-primary bg-accent font-medium' : 'hover:bg-muted/50')}>{t(`pay.${m}`)}</button>
            ))}
          </div>
          <FormField label={t('bill.note')} htmlFor="pay-note">
            <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={method === 'UPI' ? t('bill.upiRef') : ''} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={pay.isPending}>{pay.isPending && <Loader2 className="animate-spin" />} {t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
