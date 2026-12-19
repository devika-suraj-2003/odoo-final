import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { differenceInMinutes, format } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, CheckCircle2, Clock, Hourglass, Loader2, Phone, Play, ThumbsUp } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PhotoInput } from '@/components/PhotoInput'
import { QueryState } from '@/components/QueryState'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn, toId } from '@/lib/utils'
import type { Id, Booking } from '@/types'
import { useOutbox } from '@/lib/outbox'

const STUCK_REASONS = ['fieldWet', 'farmerAway', 'roadBlocked', 'waitingDiesel'] as const

export function JobScreen() {
  const { t } = useT()
  const id = toId(useParams().id)!
  const q = useQuery({ queryKey: ['op-job', id], queryFn: () => api.op.job(id) })
  return (
    <div>
      <Link to="/op/jobs" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> {t('nav.myJobs')}</Link>
      <QueryState query={q}>{(job) => <Job job={job} />}</QueryState>
    </div>
  )
}

function Job({ job }: { job: Booking }) {
  const { t } = useT()
  const qc = useQueryClient()
  const refresh = (b: Booking) => { qc.setQueryData(['op-job', b.id], b); qc.invalidateQueries({ queryKey: ['op-jobs'] }) }
  const [startPhoto, setStartPhoto] = useState<string | null>(null)
  const [endPhoto, setEndPhoto] = useState<string | null>(null)
  const [qty, setQty] = useState(String(job.estQty))
  const [otp, setOtp] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [stuckOpen, setStuckOpen] = useState(false)
  const [screenConfirm, setScreenConfirm] = useState(false)
  const [result, setResult] = useState<number | null>(null)
  const { offline } = useOutbox()
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(i) }, [])

  const start = useMutation({ mutationFn: () => api.op.start(job.id, startPhoto!), onSuccess: (b) => { refresh(b); toast.success(t('op.started')) }, onError: (e) => toast.error(toApiError(e).error) })
  const finish = useMutation({
    mutationFn: (confirmedBy: 'OTP' | 'ON_SCREEN') => api.op.finish(job.id, { photo: endPhoto!, actualQty: Number(qty), confirmedBy, otp }),
    onSuccess: (r) => { refresh(r.booking); setResult(r.amount); setScreenConfirm(false) },
    onError: (e) => { const err = toApiError(e); if (err.details?.otp) setErrors({ otp: err.error }); else toast.error(err.error) },
  })

  const checkFinish = () => {
    const e: Record<string, string> = {}
    if (!endPhoto) e.endPhoto = t('op.errPhoto')
    if (!(Number(qty) > 0)) e.qty = t('nb.errQty')
    setErrors(e)
    return Object.keys(e).length === 0
  }
  const unitLabel = job.unit === 'HOUR' ? t('nb.hours') : t('nb.acres')
  const stuckTotal = (job.stuck ?? []).reduce((s, x) => s + x.minutes, 0)

  if (result !== null || job.status === 'DONE')
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-green-600 p-6 text-center text-white">
          <CheckCircle2 className="mx-auto size-12" />
          <div className="mt-2 text-xl font-semibold">{t('op.doneTitle')}</div>
          <div className="mt-1 text-3xl font-bold">{formatRupees(result ?? Math.round((job.actualQty ?? job.estQty) * job.rate))}</div>
          <div className="mt-1 text-sm opacity-90">{offline ? t('offline.billLater', { name: job.farmerName ?? '' }) : t('op.billSent', { name: job.farmerName ?? '' })}</div>
        </div>
        <Trail job={job} />
        <Button size="xl" className="w-full" asChild><Link to="/op/jobs">{t('op.nextJob')}</Link></Button>
      </div>
    )

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between">
          <span className="font-mono text-lg font-semibold">#{job.token}</span>
          <StatusBadge status={job.status} />
        </div>
        <div className="mt-1 text-xl font-semibold">{job.farmerName}</div>
        <div className="text-muted-foreground">{job.villageName} · {job.fieldName} ({job.fieldAcres} {t('nb.acres')})</div>
        <div className="mt-2 flex items-center gap-2 text-sm"><MachineIcon type={job.machineType} className="size-6" /> {job.machineName} · {format(new Date(job.start!), 'h:mm a')}</div>
        <Button variant="outline" size="lg" className="mt-3 w-full" asChild><a href={`tel:+91${job.farmerPhone}`}><Phone /> {t('op.callFarmer')}</a></Button>
      </div>

      {job.status === 'CONFIRMED' && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">{t('op.step1')}</h2>
          <PhotoInput value={startPhoto} onChange={setStartPhoto} label={t('op.startPhoto')} error={errors.startPhoto} />
          <Button size="xl" className="w-full" disabled={start.isPending} onClick={() => { if (!startPhoto) return setErrors({ startPhoto: t('op.errPhoto') }); start.mutate() }}>
            {start.isPending ? <Loader2 className="animate-spin" /> : <Play />} {t('op.startJob')}
          </Button>
        </div>
      )}

      {job.status === 'IN_PROGRESS' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl bg-amber-50 p-4 text-amber-900">
            <Clock className="size-6" />
            <div className="flex-1">
              <div className="font-semibold">{t('op.workingFor', { min: String(differenceInMinutes(new Date(), new Date(job.startedAt ?? job.start!))) })}</div>
              <div className="text-sm">{t('op.startedAt', { time: format(new Date(job.startedAt ?? job.start!), 'h:mm a') })}{stuckTotal > 0 && ` · ${t('op.stuckTotal', { min: String(stuckTotal) })}`}</div>
            </div>
            <Button variant="outline" className="border-amber-300 bg-white" onClick={() => setStuckOpen(true)}><Hourglass /> {t('op.stuck')}</Button>
          </div>

          <h2 className="text-lg font-semibold">{t('op.step2')}</h2>
          <div>
            <Label htmlFor="op-qty" className="mb-1.5 block">{t('op.actual', { unit: unitLabel })}</Label>
            <Input id="op-qty" type="number" inputMode="decimal" step="0.25" min={0} className="h-12 text-lg" value={qty} onChange={(e) => setQty(e.target.value)} aria-invalid={!!errors.qty} />
            {errors.qty ? <p className="mt-1 text-sm text-destructive">{errors.qty}</p> : <p className="mt-1 text-xs text-muted-foreground">{t('op.amountPreview', { amount: formatRupees(Math.round((Number(qty) || 0) * job.rate)) })}</p>}
          </div>
          <PhotoInput value={endPhoto} onChange={setEndPhoto} label={t('op.endPhoto')} error={errors.endPhoto} />

          {offline ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <p className="mb-3 text-sm text-amber-950">{t('offline.finishHint')}</p>
              <Button size="xl" className="w-full" onClick={() => { if (checkFinish()) setScreenConfirm(true) }}><CheckCircle2 /> {t('op.finish')}</Button>
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-4">
              <Label htmlFor="op-otp" className="mb-1 block">{t('op.otpLabel')}</Label>
              <p className="mb-2 text-xs text-muted-foreground">{t('op.otpHint')}</p>
              <Input id="op-otp" inputMode="numeric" maxLength={4} className="h-12 text-center font-mono text-2xl tracking-[0.5em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} aria-invalid={!!errors.otp} placeholder="••••" />
              {errors.otp && <p className="mt-1 text-sm text-destructive">{errors.otp}</p>}
              <Button size="xl" className="mt-3 w-full" disabled={finish.isPending} onClick={() => { if (!checkFinish()) return; if (otp.length !== 4) return setErrors({ otp: t('op.errOtp') }); finish.mutate('OTP') }}>
                {finish.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {t('op.finish')}
              </Button>
              <button type="button" className="mt-3 w-full text-center text-sm text-primary underline" onClick={() => { if (checkFinish()) setScreenConfirm(true) }}>{t('op.noSignal')}</button>
            </div>
          )}
        </div>
      )}

      <StuckDialog open={stuckOpen} onOpenChange={setStuckOpen} jobId={job.id} onSaved={refresh} />

      {/* Farmer confirms on the operator's phone when there's no signal for the SMS code */}
      <Dialog open={screenConfirm} onOpenChange={setScreenConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-deva text-xl">{t('op.farmerAsk', { name: job.farmerName?.split(' ')[0] ?? '' })}</DialogTitle>
            <DialogDescription className="font-deva text-base">{t('op.farmerAskBody', { qty, unit: unitLabel, amount: formatRupees(Math.round((Number(qty) || 0) * job.rate)) })}</DialogDescription>
          </DialogHeader>
          {endPhoto && <img src={endPhoto} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />}
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button size="xl" className="w-full font-deva" disabled={finish.isPending} onClick={() => finish.mutate('ON_SCREEN')}><ThumbsUp /> {t('op.farmerYes')}</Button>
            <Button size="lg" variant="outline" className="w-full font-deva" onClick={() => setScreenConfirm(false)}>{t('op.farmerNo')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function StuckDialog({ open, onOpenChange, jobId, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; jobId: Id; onSaved: (b: Booking) => void }) {
  const { t } = useT()
  const [reason, setReason] = useState<(typeof STUCK_REASONS)[number] | ''>('')
  const [minutes, setMinutes] = useState(30)
  const save = useMutation({ mutationFn: () => api.op.stuck(jobId, minutes, t(`op.reason.${reason}`)), onSuccess: (b) => { onSaved(b); onOpenChange(false); setReason(''); toast.success(t('op.stuckSaved')) } })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('op.stuck')}</DialogTitle>
          <DialogDescription>{t('op.stuckHint')}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {STUCK_REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={cn('rounded-lg border p-3 text-sm', reason === r ? 'border-primary bg-accent font-medium' : 'hover:bg-muted/50')}>{t(`op.reason.${r}`)}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {[15, 30, 60, 120].map((m) => (
            <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={cn('flex-1 rounded-lg border py-2 text-sm', minutes === m ? 'border-primary bg-accent font-medium' : 'hover:bg-muted/50')}>{m} {t('op.min')}</button>
          ))}
        </div>
        <DialogFooter>
          <Button size="lg" className="w-full" disabled={!reason || save.isPending} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Proof photo trail: what the farmer and owner see on the bill. */
function Trail({ job }: { job: Booking }) {
  const { t } = useT()
  return (
    <div className="rounded-xl border bg-card p-4">
      <h3 className="mb-3 font-semibold">{t('op.trail')}</h3>
      <div className="grid grid-cols-2 gap-2">
        {[{ src: job.startPhoto, at: job.startedAt, label: t('op.startPhotoShort') }, { src: job.endPhoto, at: job.finishedAt, label: t('op.endPhotoShort') }].map((p) => (
          <div key={p.label}>
            {p.src ? <img src={p.src} alt={p.label} className="aspect-[4/3] w-full rounded-lg object-cover" /> : <div className="grid aspect-[4/3] place-items-center rounded-lg bg-muted text-xs text-muted-foreground">{t('op.noPhoto')}</div>}
            <div className="mt-1 text-xs text-muted-foreground">{p.label}{p.at && ` · ${format(new Date(p.at), 'h:mm a')}`}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-1 text-sm text-muted-foreground">
        {job.actualQty != null && <div>{t('op.trailQty', { qty: String(job.actualQty), est: String(job.estQty) })}</div>}
        {job.confirmedBy && <div>{t(job.confirmedBy === 'OTP' ? 'op.confirmedOtp' : 'op.confirmedScreen')}</div>}
        {(job.stuck ?? []).map((s, i) => <div key={i}>{t('op.trailStuck', { min: String(s.minutes), reason: s.reason })}</div>)}
      </div>
    </div>
  )
}
