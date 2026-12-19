import type { Id } from '@/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { formatDistanceToNowStrict } from 'date-fns'
import { toast } from 'sonner'
import { BellRing, Loader2, MessageCircle } from 'lucide-react'
import { api } from '@/api/api'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { reminderMessage, whatsappLink } from '@/lib/booking'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'

const recent = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 3 * 86_400_000

export function Reminders() {
  const { t } = useT()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['khata'], queryFn: api.khata.list })
  const [picked, setPicked] = useState<Set<Id> | null>(null)
  const send = useMutation({
    mutationFn: (ids: Id[]) => api.khata.remind(ids),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['khata'] }); setPicked(new Set()); toast.success(t('rem.sent', { sent: String(r.sent), skipped: String(r.skipped) })) },
  })
  return (
    <div>
      <PageHeader title={t('rem.title')} description={t('rem.hint')} />
      <QueryState query={q}>
        {(rows) => {
          const owing = rows.filter((r) => r.balance > 0)
          // default: everyone who owes and wasn't reminded in the last 3 days
          const sel = picked ?? new Set(owing.filter((r) => !recent(r.lastReminderAt)).map((r) => r.id))
          const toggle = (id: Id) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n) }
          const sample = owing[0]
          return (
            <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
              <Card className="gap-0 divide-y py-0">
                {owing.map((r) => {
                  const blocked = recent(r.lastReminderAt)
                  return (
                    <label key={r.id} className={cn('flex cursor-pointer items-center gap-4 px-5 py-3.5', blocked && 'cursor-not-allowed opacity-60')}>
                      <input type="checkbox" className="size-4 accent-green-600" disabled={blocked} checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {t('khata.days', { n: String(r.oldestUnpaidDays) })}
                          {r.lastReminderAt && ` · ${t('rem.last', { when: formatDistanceToNowStrict(new Date(r.lastReminderAt), { addSuffix: true }) })}`}
                        </div>
                      </div>
                      <div className="font-medium text-red-600 tabular-nums">{formatRupees(r.balance)}</div>
                      <Button size="icon" variant="ghost" className="text-[#128C7E]" asChild aria-label="WhatsApp">
                        <a href={whatsappLink(r.phone, reminderMessage({ lang: r.language, name: r.name, amount: formatRupees(r.balance), link: `${location.origin}/bill/b${r.id}` }))} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><MessageCircle /></a>
                      </Button>
                    </label>
                  )
                })}
              </Card>
              <Card className="gap-4 p-5 lg:sticky lg:top-20">
                <div className="text-sm font-medium text-muted-foreground">{t('rem.preview')}</div>
                {sample && <div className="rounded-lg rounded-tl-none bg-[#e7f8e9] p-3 font-deva text-sm leading-relaxed">{reminderMessage({ lang: 'hi', name: sample.name, amount: formatRupees(sample.balance), link: `${location.host}/bill/b${sample.id}` })}</div>}
                <p className="text-xs text-muted-foreground">{t('rem.rule')}</p>
                <Button size="lg" disabled={sel.size === 0 || send.isPending} onClick={() => send.mutate([...sel])}>
                  {send.isPending ? <Loader2 className="animate-spin" /> : <BellRing />} {t('rem.send', { n: String(sel.size) })}
                </Button>
              </Card>
            </div>
          )
        }}
      </QueryState>
    </div>
  )
}
