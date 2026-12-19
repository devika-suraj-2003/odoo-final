import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { format } from 'date-fns'
import { Award, Download, Receipt, Volume2 } from 'lucide-react'
import { extra, type Passbook as PassbookData } from '@/api/extra'
import { Logo } from '@/components/Logo'
import { MachineIcon } from '@/components/MachineIcon'
import { QueryState } from '@/components/QueryState'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/I18nProvider'
import { speakHindi } from '@/lib/speak'
import { formatAcres, formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

/** The farmer's own page from the SMS link: jobs, balance, certificate. No login. */
export function Passbook() {
  const { t, lang, setLang } = useT()
  const token = useParams().token ?? ''
  const q = useQuery({ queryKey: ['passbook', token], queryFn: () => extra.passbook(token) })
  return (
    <div className="app-bg min-h-svh px-3 py-5">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Logo subtitle={t('pb.subtitle')} />
          <Button size="sm" variant="outline" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>{lang === 'en' ? 'हिंदी' : 'English'}</Button>
        </div>
        <QueryState query={q}>{(p) => <Body p={p} />}</QueryState>
      </div>
    </div>
  )
}

function Body({ p }: { p: PassbookData }) {
  const { t } = useT()
  const cert = useRef<HTMLDivElement>(null)
  const summary = `राम राम ${p.farmer.name.split(' ')[0]} जी। आपके ${p.jobs.length} काम दर्ज हैं। ${p.balance > 0 ? `आपका ${p.balance} रुपये बाकी है।` : 'आपका कोई बकाया नहीं है।'} धन्यवाद, धरती कृषि सेवा।`
  const download = async () => {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
    const canvas = await html2canvas(cert.current!, { scale: 2, backgroundColor: '#ffffff' })
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a5' })
    const w = doc.internal.pageSize.getWidth() - 40
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 20, 20, w, (canvas.height * w) / canvas.width)
    doc.save(`No-stubble-certificate-${p.certificate!.number}.pdf`)
  }
  return (
    <>
      <div className="rounded-xl bg-brand-dark p-5 text-white">
        <div className="text-sm opacity-80">{p.farmer.villageName}</div>
        <div className="text-2xl font-semibold">{p.farmer.name}</div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div><div className="text-xs opacity-75">{t('farmer.totalLand')}</div><div className="text-lg font-semibold">{formatAcres(p.acres)}</div></div>
          <div><div className="text-xs opacity-75">{t('bill.due')}</div><div className={cn('text-lg font-semibold', p.balance > 0 && 'text-amber-300')}>{formatRupees(p.balance)}</div></div>
        </div>
        <div className="mt-4 flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => speakHindi(summary)}><Volume2 /> {t('pb.listen')}</Button>
          <Button size="sm" variant="secondary" asChild><Link to={`/bill/${p.billToken}`}><Receipt /> {t('pb.bill')}</Link></Button>
        </div>
      </div>

      {p.certificate && (
        <div className="space-y-2">
          <div ref={cert} className="relative overflow-hidden rounded-xl border-4 border-double border-green-700 bg-white p-5 text-center text-slate-900">
            <Award className="mx-auto size-10 text-green-700" />
            <div className="mt-1 text-xs tracking-wide text-green-800">{t('pb.certKicker')}</div>
            <div className="font-deva text-xl font-bold">पराली मुक्त किसान</div>
            <div className="text-sm font-semibold">{t('pb.certTitle')}</div>
            <p className="mt-2 text-sm">{t('pb.certBody', { name: p.farmer.name, village: p.farmer.villageName ?? '', acres: formatAcres(p.certificate.acres) })}</p>
            <div className="mt-3 flex justify-between text-xs text-slate-500"><span>No. {p.certificate.number}</span><span>{format(new Date(p.certificate.date), 'd MMM yyyy')}</span></div>
          </div>
          <Button variant="outline" className="w-full" onClick={download}><Download /> {t('pb.downloadCert')}</Button>
        </div>
      )}

      <div className="rounded-xl border bg-card">
        <div className="border-b px-4 py-3 font-semibold">{t('pb.jobs')}</div>
        {p.jobs.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t('farmer.noBookings')}</p>}
        {p.jobs.map((j) => (
          <div key={j.token} className="flex items-center gap-3 border-b px-4 py-3 last:border-0">
            <MachineIcon type={j.type} />
            <div className="flex-1">
              <div className="text-sm font-medium">{t(`machine.${j.type}`)} <span className="text-muted-foreground">#{j.token}</span></div>
              <div className="text-xs text-muted-foreground">{j.start ? format(new Date(j.start), 'd MMM, h:mm a') : t('status.WAITING_RAIN')}</div>
            </div>
            <div className="text-right"><StatusBadge status={j.status} /><div className="mt-1 text-xs tabular-nums">{formatRupees(j.amount)}</div></div>
          </div>
        ))}
      </div>
    </>
  )
}
