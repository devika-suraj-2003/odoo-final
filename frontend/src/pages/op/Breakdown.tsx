import type { Id } from '@/types'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, PackageX, Wrench } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { PhotoInput } from '@/components/PhotoInput'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/I18nProvider'
import { cn, toId } from '@/lib/utils'

export function Breakdown() {
  const { t } = useT()
  const machines = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  const parts = useQuery({ queryKey: ['parts'], queryFn: api.parts.list })
  const jobs = useQuery({ queryKey: ['op-jobs'], queryFn: api.op.jobs })
  const [picked, setPicked] = useState('')
  // Until the operator picks one: the machine of their current or next job, else the first machine.
  const myJob = (jobs.data ?? []).find((b) => b.status === 'IN_PROGRESS') ?? (jobs.data ?? []).find((b) => b.status === 'CONFIRMED')
  const fallback = myJob?.tractorId ?? myJob?.machineId ?? machines.data?.[0]?.id
  const machineId = picked || (fallback != null ? String(fallback) : '')
  const setMachineId = setPicked
  const [partId, setPartId] = useState<Id | null>(null)
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const send = useMutation({ mutationFn: () => api.op.breakdown({ machineId: toId(machineId)!, partId, note, photo }), onError: (e) => toast.error(toApiError(e).error) })
  const machine = machines.data?.find((m) => m.id === toId(machineId))
  const options = (parts.data ?? []).filter((p) => p.forType === 'ANY' || p.forType === machine?.type)

  if (send.data) {
    const r = send.data
    return (
      <div className="space-y-4">
        <div className={cn('rounded-xl p-5', r.inStock ? 'bg-green-600 text-white' : 'bg-red-50 text-red-900')}>
          {r.inStock ? <CheckCircle2 className="size-8" /> : <PackageX className="size-8" />}
          <div className="mt-2 text-lg font-semibold">{r.inStock ? t('bd.inStock', { part: r.part!.name, qty: String(r.part!.qty) }) : r.part ? t('bd.outOfStock', { part: r.part.name }) : t('bd.reported')}</div>
          <p className="mt-1 text-sm opacity-90">{t('bd.mechanic', { name: r.mechanicName })}</p>
        </div>
        {r.affectedTokens.length > 0 && (
          <div className="rounded-xl border bg-card p-4 text-sm">
            <div className="font-semibold">{t('bd.affected', { n: String(r.affectedTokens.length) })}</div>
            <div className="mt-1 text-muted-foreground">{r.affectedTokens.map((x) => `#${x}`).join(', ')} · {t('bd.smsSent')}</div>
          </div>
        )}
        <Button size="xl" variant="outline" className="w-full" onClick={() => { send.reset(); setPartId(null); setNote(''); setPhoto(null) }}>{t('bd.done')}</Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold lg:text-2xl">{t('nav.breakdown')}</h1>
      {/* Phone: one column. Laptop: what broke on the left, the photo and Send on the right */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-4 lg:rounded-xl lg:border lg:bg-card lg:p-6">
      <FormField label={t('nb.whichMachine')}>
        <Select value={machineId} onValueChange={(v) => { setMachineId(v); setPartId(null) }}>
          <SelectTrigger className="h-12"><SelectValue /></SelectTrigger>
          <SelectContent>{(machines.data ?? []).map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}</SelectContent>
        </Select>
      </FormField>
      <div>
        <div className="mb-1.5 text-sm font-medium">{t('bd.whatBroke')}</div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
          {options.map((p) => (
            <button key={p.id} type="button" aria-pressed={partId === p.id} onClick={() => { setPartId(p.id); setError(null) }}
              className={cn('rounded-lg border p-3 text-left text-sm', partId === p.id ? 'border-primary bg-accent font-medium' : 'bg-card hover:bg-muted/50')}>
              <Wrench className="mb-1 size-4 text-muted-foreground" /> {p.name}
            </button>
          ))}
          <button type="button" aria-pressed={partId === 0} onClick={() => { setPartId(0); setError(null) }} className={cn('rounded-lg border p-3 text-left text-sm', partId === 0 ? 'border-primary bg-accent font-medium' : 'bg-card hover:bg-muted/50')}>{t('bd.notSure')}</button>
        </div>
        {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}
      </div>
      <FormField label={t('bd.note')} htmlFor="bd-note">
        <Textarea id="bd-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('bd.notePlaceholder')} />
      </FormField>
      </div>
      <div className="space-y-4">
      <PhotoInput value={photo} onChange={setPhoto} label={t('bd.photo')} />
      <Button size="xl" variant="destructive" className="w-full" disabled={send.isPending} onClick={() => { if (partId === null) return setError(t('bd.errPart')); send.mutate() }}>
        {send.isPending && <Loader2 className="animate-spin" />} {t('bd.send')}
      </Button>
      </div>
      </div>
    </div>
  )
}
