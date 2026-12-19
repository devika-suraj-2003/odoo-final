import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { MessageCircle, MessageSquareText, RotateCw, Volume2 } from 'lucide-react'
import { extra } from '@/api/extra'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { speakHindi } from '@/lib/speak'
import { whatsappLink } from '@/lib/booking'
import { cn } from '@/lib/utils'

const STATUS = { SENT: 'bg-green-50 text-green-700', QUEUED: 'bg-slate-100 text-slate-700', FAILED: 'bg-red-50 text-red-700' }

export function Messages() {
  const { t } = useT()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<'all' | 'FAILED'>('all')
  const q = useQuery({ queryKey: ['messages'], queryFn: extra.messages.list })
  const resend = useMutation({ mutationFn: extra.messages.resend, onSuccess: () => { qc.invalidateQueries({ queryKey: ['messages'] }); toast.success(t('msg.resent')) } })
  return (
    <div>
      <PageHeader title={t('nav.messages')} description={t('msg.hint')} />
      <QueryState query={q}>
        {(list) => {
          const failed = list.filter((m) => m.status === 'FAILED')
          return (
            <>
              <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)} className="mb-3">
                <TabsList>
                  <TabsTrigger value="all">{t('sch.all')} ({list.length})</TabsTrigger>
                  <TabsTrigger value="FAILED">{t('msg.failed')} ({failed.length})</TabsTrigger>
                </TabsList>
              </Tabs>
              <Card className="gap-0 divide-y py-0">
                {(filter === 'all' ? list : failed).map((m) => (
                  <div key={m.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', m.channel === 'SMS' ? 'bg-sky-50 text-sky-700' : 'bg-green-50 text-[#128C7E]')}>{m.channel === 'SMS' ? <MessageSquareText className="size-4" /> : <MessageCircle className="size-4" />}</span>
                    <div className="min-w-64 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{m.farmerName}</span>
                        <span className="text-xs text-muted-foreground">{t(`msg.e.${m.event}`)} · {format(new Date(m.at), 'd MMM, h:mm a')}</span>
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[m.status])}>{t(`msg.s.${m.status}`)}</span>
                      </div>
                      <p className="mt-1 font-deva text-sm leading-relaxed text-slate-700">{m.text}</p>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label={t('msg.listen')} title={t('msg.listen')} onClick={() => { if (!speakHindi(m.text)) toast.error(t('msg.noVoice')) }}><Volume2 /></Button>
                      {m.status === 'FAILED' && <Button size="sm" variant="outline" onClick={() => resend.mutate(m.id)}><RotateCw /> {t('msg.resend')}</Button>}
                      <Button size="icon" variant="ghost" className="text-[#128C7E]" asChild aria-label="WhatsApp"><a href={whatsappLink(m.phone, m.text)} target="_blank" rel="noreferrer"><MessageCircle /></a></Button>
                    </div>
                  </div>
                ))}
              </Card>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
