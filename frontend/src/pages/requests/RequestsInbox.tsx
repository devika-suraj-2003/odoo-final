import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDistanceToNowStrict } from 'date-fns'
import { toast } from 'sonner'
import { Check, Footprints, Globe, Loader2, Mic, Phone, PhoneIncoming, PhoneMissed, Plus, Users, X } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'
import { cn } from '@/lib/utils'
import type { Id, Request, RequestSource } from '@/types'

const SOURCE: Record<RequestSource, { icon: typeof Phone; cls: string }> = {
  CALL: { icon: PhoneIncoming, cls: 'bg-green-50 text-green-700' },
  MISSED_CALL: { icon: PhoneMissed, cls: 'bg-red-50 text-red-600' },
  WHATSAPP_VOICE: { icon: Mic, cls: 'bg-emerald-50 text-emerald-700' },
  WALK_IN: { icon: Footprints, cls: 'bg-slate-100 text-slate-700' },
  SARPANCH: { icon: Users, cls: 'bg-amber-50 text-amber-700' },
  WEB: { icon: Globe, cls: 'bg-sky-50 text-sky-700' },
}
const TWO_HOURS = 2 * 3600_000
const CLOSE_REASONS = ['noMachine', 'notInterested', 'wrongNumber', 'duplicate', 'other'] as const

export function RequestsInbox() {
  const { t } = useT()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'open' | 'all'>('open')
  const [missedPhone, setMissedPhone] = useState('')
  const [missedError, setMissedError] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [closing, setClosing] = useState<Request | null>(null)
  const query = useQuery({ queryKey: ['requests'], queryFn: api.requests.list })
  const invalidate = () => qc.invalidateQueries({ queryKey: ['requests'] })

  const logMissed = useMutation({
    mutationFn: (phone: string) => api.requests.create({ source: 'MISSED_CALL', phone }),
    onSuccess: (r) => {
      invalidate()
      setMissedPhone('')
      toast.success(t('req.missedLogged'), { description: t('req.autoReply', { token: String(r.token ?? String(r.id).slice(-2)) }) })
    },
    onError: (e) => toast.error(toApiError(e).error),
  })
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: Id; patch: Parameters<typeof api.requests.update>[1] }) => api.requests.update(id, patch),
    onSuccess: invalidate,
    onError: (e) => toast.error(toApiError(e).error),
  })

  const submitMissed = (e: React.FormEvent) => {
    e.preventDefault()
    if (!PHONE_REGEX.test(missedPhone)) return setMissedError(t('login.phoneInvalid'))
    setMissedError(null)
    logMissed.mutate(missedPhone)
  }

  return (
    <div>
      <PageHeader title={t('nav.requests')} description={t('req.hint')} actions={<Button onClick={() => setNewOpen(true)}><Plus /> {t('req.new')}</Button>} />

      {/* One-tap missed call log */}
      <Card className="mb-5 gap-3 p-4">
        <form onSubmit={submitMissed} className="flex flex-wrap items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600"><PhoneMissed className="size-5" /></span>
          <div className="min-w-56 flex-1">
            <div className="text-sm font-medium">{t('req.logMissed')}</div>
            <div className="text-xs text-muted-foreground">{t('req.logMissedHint')}</div>
          </div>
          <div className="w-full space-y-1 sm:w-56">
            <Input value={missedPhone} onChange={(e) => setMissedPhone(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={10} placeholder="98930 11130" aria-invalid={!!missedError} aria-label={t('login.phone')} />
            {missedError && <p className="text-xs text-destructive">{missedError}</p>}
          </div>
          <Button type="submit" disabled={logMissed.isPending}>{logMissed.isPending && <Loader2 className="animate-spin" />} {t('req.log')}</Button>
        </form>
      </Card>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mb-3">
        <TabsList>
          <TabsTrigger value="open">{t('req.open')}</TabsTrigger>
          <TabsTrigger value="all">{t('req.all')}</TabsTrigger>
        </TabsList>
      </Tabs>

      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {(d) => {
          const items = d.items.filter((r) => tab === 'all' || r.status === 'NEW' || r.status === 'CALLED_BACK')
          return (
            <Card className="gap-0 divide-y py-0">
              {items.length === 0 && <div className="p-8 text-center text-sm text-muted-foreground">{t('req.allClear')}</div>}
              {items.map((r) => {
                const { icon: Icon, cls } = SOURCE[r.source]
                const late = r.status === 'NEW' && Date.now() - new Date(r.createdAt).getTime() > TWO_HOURS
                return (
                  <div key={r.id} className={cn('flex flex-wrap items-center gap-4 px-5 py-4', late && 'bg-red-50/60')}>
                    <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', cls)}><Icon className="size-5" /></span>
                    <div className="min-w-48 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{r.farmerName ?? r.phone.replace(/(\d{5})(\d{5})/, '$1 $2')}</span>
                        {r.token != null && <span className="rounded-md bg-brand-dark px-2 py-0.5 font-mono text-sm font-semibold text-white">#{r.token}</span>}
                        {!r.farmerId && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">{t('req.newCaller')}</span>}
                        <span className="text-xs text-muted-foreground">{t(`source.${r.source}`)}</span>
                      </div>
                      {r.note && <div className="mt-0.5 text-sm text-muted-foreground">{r.note}</div>}
                      <div className={cn('mt-0.5 text-xs', late ? 'font-medium text-red-600' : 'text-muted-foreground')}>
                        {formatDistanceToNowStrict(new Date(r.createdAt), { addSuffix: true })}
                        {late && ` · ${t('req.notCalledBack')}`}
                        {r.status === 'CLOSED' && ` · ${t('req.closed')}: ${r.closedReason}`}
                        {r.status === 'BOOKED' && ` · ${t('req.booked')}`}
                      </div>
                    </div>
                    {(r.status === 'NEW' || r.status === 'CALLED_BACK') && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" asChild><a href={`tel:+91${r.phone}`}><Phone /> {t('farmer.call')}</a></Button>
                        {r.status === 'NEW' && (
                          <Button variant="outline" size="sm" onClick={() => update.mutate({ id: r.id, patch: { status: 'CALLED_BACK' } })}><Check /> {t('req.calledBack')}</Button>
                        )}
                        <Button size="sm" asChild onClick={() => update.mutate({ id: r.id, patch: { status: 'BOOKED' } })}>
                          <Link to={`/bookings/new?${r.farmerId ? `farmer=${r.farmerId}` : `phone=${r.phone}`}&request=${r.id}`}>{t('req.convert')}</Link>
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={t('req.close')} onClick={() => setClosing(r)}><X /></Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </Card>
          )
        }}
      </QueryState>

      <NewRequestDialog open={newOpen} onOpenChange={setNewOpen} onDone={invalidate} />
      <CloseDialog request={closing} onClose={() => setClosing(null)} onConfirm={(reason, lost) => { if (closing) update.mutate({ id: closing.id, patch: { status: 'CLOSED', closedReason: reason, lostDemand: lost } }); setClosing(null) }} />
    </div>
  )
}

function NewRequestDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { t } = useT()
  const [source, setSource] = useState<RequestSource>('CALL')
  const [phone, setPhone] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () => api.requests.create({ source, phone, note }),
    onSuccess: () => { onDone(); onOpenChange(false); setPhone(''); setNote(''); toast.success(t('req.saved')) },
    onError: (e) => toast.error(toApiError(e).error),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('req.new')}</DialogTitle>
          <DialogDescription>{t('req.newHint')}</DialogDescription>
        </DialogHeader>
        <form id="new-req" className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); if (!PHONE_REGEX.test(phone)) return setError(t('login.phoneInvalid')); setError(null); create.mutate() }}>
          <FormField label={t('req.source')}>
            <Select value={source} onValueChange={(v) => setSource(v as RequestSource)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(SOURCE) as RequestSource[]).map((s) => <SelectItem key={s} value={s}>{t(`source.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label={t('login.phone')} htmlFor="nr-phone" error={error ?? undefined}>
            <Input id="nr-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={10} aria-invalid={!!error} />
          </FormField>
          <FormField label={t('req.note')} htmlFor="nr-note">
            <Textarea id="nr-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('req.notePlaceholder')} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" form="new-req" disabled={create.isPending}>{create.isPending && <Loader2 className="animate-spin" />} {t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CloseDialog({ request, onClose, onConfirm }: { request: Request | null; onClose: () => void; onConfirm: (reason: string, lostDemand: boolean) => void }) {
  const { t } = useT()
  const [reason, setReason] = useState<(typeof CLOSE_REASONS)[number] | ''>('')
  const [error, setError] = useState(false)
  return (
    <Dialog open={!!request} onOpenChange={(o) => { if (!o) { onClose(); setReason(''); setError(false) } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('req.close')}</DialogTitle>
          <DialogDescription>{t('req.closeHint')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {CLOSE_REASONS.map((r) => (
            <button key={r} type="button" onClick={() => { setReason(r); setError(false) }} aria-pressed={reason === r}
              className={cn('rounded-md border px-3 py-2 text-left text-sm', reason === r ? 'border-primary bg-accent font-medium text-accent-foreground' : 'hover:bg-muted')}>
              {t(`req.reason.${r}`)}
              {r === 'noMachine' && <span className="ml-2 text-xs text-muted-foreground">{t('req.countsLost')}</span>}
            </button>
          ))}
          {error && <p className="text-sm text-destructive">{t('req.reasonRequired')}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="destructive" onClick={() => { if (!reason) return setError(true); onConfirm(t(`req.reason.${reason}`), reason === 'noMachine'); setReason('') }}>{t('req.close')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
