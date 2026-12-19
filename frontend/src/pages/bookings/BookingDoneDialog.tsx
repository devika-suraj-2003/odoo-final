import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckCircle2, Copy, MessageCircle } from 'lucide-react'
import type { BookingMessage } from '@/api/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useT } from '@/i18n/I18nProvider'
import { whatsappLink } from '@/lib/booking'

/** Shown after booking: token per farmer, the SMS text, and a WhatsApp button as backup. */
export function BookingDoneDialog({ messages, onNew }: { messages: BookingMessage[] | null; onNew: () => void }) {
  const { t } = useT()
  return (
    <Dialog open={!!messages} onOpenChange={(o) => { if (!o) onNew() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="size-5 text-green-600" /> {t('nb.doneTitle', { n: String(messages?.length ?? 0) })}</DialogTitle>
          <DialogDescription>{t('nb.doneHint')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {messages?.map((m) => (
            <div key={m.token} className="rounded-lg border p-3">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-medium">{m.farmerName}</span>
                <span className="rounded-md bg-brand-dark px-2 py-0.5 font-mono text-sm font-semibold text-white">#{m.token}</span>
              </div>
              <div className="rounded-lg rounded-tl-none bg-[#e7f8e9] p-3 font-deva text-sm leading-relaxed text-slate-800">{m.text}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5a]" asChild>
                  <a href={whatsappLink(m.phone, m.text)} target="_blank" rel="noreferrer"><MessageCircle /> {t('nb.whatsapp')}</a>
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(m.text).then(() => toast.success(t('nb.copied')))}><Copy /> {t('nb.copy')}</Button>
              </div>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" asChild><Link to="/schedule">{t('nb.toSchedule')}</Link></Button>
          <Button onClick={onNew}>{t('nb.another')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
