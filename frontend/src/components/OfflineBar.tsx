import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { CloudUpload, Loader2, WifiOff } from 'lucide-react'
import { api } from '@/api/api'
import { flushOutbox, setForcedOffline, useOutbox } from '@/lib/outbox'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'

/** Signal strip for the operator phone: shows saved actions and sends them when the signal returns. */
export function OfflineBar() {
  const { t } = useT()
  const qc = useQueryClient()
  const { offline, forced, items } = useOutbox()

  // Signal is back and something is waiting: send it.
  useEffect(() => {
    if (offline || items.length === 0) return
    flushOutbox(api.op.sendSaved).then(({ sent, rejected }) => {
      if (!sent && !rejected.length) return
      if (sent) toast.success(t('offline.sent', { n: String(sent) }))
      for (const r of rejected) toast.error(t('offline.rejected', { what: r.label }))
      qc.invalidateQueries({ queryKey: ['op-jobs'] })
      qc.invalidateQueries({ queryKey: ['op-job'] })
    })
  }, [offline, items.length, qc, t])

  const sending = !offline && items.length > 0

  return (
    <div className={cn('px-4 py-2 text-sm', offline ? 'bg-amber-100 text-amber-950' : sending ? 'bg-sky-50 text-sky-900' : 'bg-green-50 text-green-900')}>
      <div className="flex items-center gap-2">
        {offline ? <WifiOff className="size-4 shrink-0" /> : sending ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <CloudUpload className="size-4 shrink-0" />}
        <span className="flex-1 font-medium">
          {offline ? t('offline.noSignal') : sending ? t('offline.sending', { n: String(items.length) }) : t('offline.allSent')}
        </span>
        {/* Demo switch so the offline flow can be shown without turning off Wi-Fi */}
        <label className="flex cursor-pointer items-center gap-1.5 text-xs">
          <input type="checkbox" className="size-4 accent-amber-600" checked={forced} onChange={(e) => setForcedOffline(e.target.checked)} />
          {t('offline.pretend')}
        </label>
      </div>
      {offline && (
        <div className="mt-1 text-xs">
          {items.length === 0 ? t('offline.keepWorking') : t('offline.saved', { n: String(items.length) })}
          {items.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {items.map((i) => (
                <li key={i.id} className="flex justify-between gap-2 font-mono">
                  <span>{i.label}</span>
                  <span>{new Date(i.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
