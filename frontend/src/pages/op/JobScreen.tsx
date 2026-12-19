import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { differenceInMinutes, format } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, CheckCircle2, Clock, Hourglass, Loader2, MessageSquareText, Phone, Play, ThumbsUp } from 'lucide-react'
import { api, live, MOCK_OTP, toApiError, type JobBill, type JobEnd } from '@/api/api'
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
  const [startMeter, setStartMeter] = useState('')
  const [endPhoto, setEndPhoto] = useState<string | null>(null)
  const [endMeter, setEndMeter] = useState('')
  const [acres, setAcres] = useState(String(job.unit === 'ACRE' ? job.estQty : job.fieldAcres ?? job.estQty))
  const [otp, setOtp] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [stuckOpen, setStuckOpen] = useState(false)
  const [screenConfirm, setScreenConfirm] = useState(false)
  /** Set once the code is texted: the readings are saved and the farmer has the code. */
  const [preview, setPreview] = useState<JobBill | null>(null)
  const [result, setResult] = useState<number | null>(null)
  const { offline } = useOutbox()
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(i) }, [])

  const meterHours = job.meterStart != null && endMeter !== '' ? Math.max(0, Math.round((Number(endMeter) - job.meterStart) * 100) / 100) : null
  /** What the farmer pays for: meter hours for HOUR jobs, acres for ACRE jobs. */
  const qty = job.unit === 'HOUR' ? meterHours ?? 0 : Number(acres) || 0
  const amountNow = Math.round(qty * job.rate)
  const endInput = (): JobEnd => ({ photo: endPhoto!, endMeter: Number(endMeter), acresDone: Number(acres) })
  const onDone = (r: JobBill) => { refresh(r.booking); setResult(r.amount); setScreenConfirm(false) }
  const showError = (e: unknown) => { const err = toApiError(e); if (err.details?.otp) setErrors({ otp: err.error }); else toast.error(err.error) }

  const start = useMutation({ mutationFn: () => api.op.start(job.id, startPhoto!, Number(startMeter)), onSuccess: (b) => { refresh(b); toast.success(t('op.started')) }, onError: (e) => toast.error(toApiError(e).error) })
  const sendCode = useMutation({
    mutationFn: () => api.op.sendCode(job.id, endInput()),
    onSuccess: (r) => { setPreview(r); setOtp(''); if (r.warning) toast.warning(r.warning); if (!live('jobs')) toast.info(t('op.demoCode', { code: MOCK_OTP })) },
    onError: showError,
  })
  const confirmCode = useMutation({ mutationFn: () => api.op.confirmCode(job.id, otp), onSuccess: onDone, onError: showError })
  const onScreen = useMutation({ mutationFn: () => api.op.finishOnScreen(job.id, endInput(), job.farmerName ?? 'Farmer'), onSuccess: onDone, onError: showError })

  const checkStart = () => {
    const e: Record<string, string> = {}
    if (!startPhoto) e.startPhoto = t('op.errPhoto')
    if (startMeter === '' || !(Number(startMeter) >= 0)) e.startMeter = t('op.errMeter')
    setErrors(e)
    return Object.keys(e).length === 0
  }
  const checkFinish = () => {
    const e: Record<string, string> = {}
    if (!endPhoto) e.endPhoto = t('op.errPhoto')
    if (endMeter === '') e.endMeter = t('op.errMeter')
    else if (job.meterStart != null && Number(endMeter) <= job.meterStart) e.endMeter = t('op.errMeterLow', { start: String(job.meterStart) })
    if (!(Number(acres) > 0)) e.acres = t('nb.errQty')
    setErrors(e)
    return Object.keys(e).length === 0
  }
  const unitLabel = job.unit === 'HOUR' ? t('nb.hours') : t('nb.acres')
  const stuckTotal = (job.stuck ?? []).reduce((s, x) => s + x.minutes, 0)

  if (result !== null || job.status === 'DONE')
    return (
      <div className="space-y-4 lg:max-w-3xl">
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
    // Laptop: the job card stays on the left while the steps fill the right
    <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-6 lg:space-y-0">
      <div className="rounded-xl border bg-card p-4 lg:sticky lg:top-24 lg:p-6">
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
          <Field id="op-start-meter" label={t('op.meterStart')} error={errors.startMeter}>
            <Input id="op-start-meter" type="number" inputMode="decimal" step="0.1" min={0} className="h-12 text-lg" value={startMeter} onChange={(e) => setStartMeter(e.target.value)} aria-invalid={!!errors.startMeter} />
          </Field>
          <PhotoInput value={startPhoto} onChange={setStartPhoto} label={t('op.startPhoto')} error={errors.startPhoto} />
          <Button size="xl" className="w-full" disabled={start.isPending} onClick={() => { if (checkStart()) start.mutate() }}>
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
          <fieldset disabled={!!preview} className="space-y-4 disabled:opacity-70">
            <Field id="op-end-meter" label={t('op.meterEnd')} error={errors.endMeter} hint={meterHours != null ? t('op.hoursFromMeter', { hours: String(meterHours) }) : undefined}>
              <Input id="op-end-meter" type="number" inputMode="decimal" step="0.1" min={0} className="h-12 text-lg" value={endMeter} onChange={(e) => setEndMeter(e.target.value)} aria-invalid={!!errors.endMeter} />
            </Field>
            <Field id="op-acres" label={t('op.acresDone')} error={errors.acres} hint={job.unit === 'ACRE' || meterHours != null ? t('op.amountPreview', { amount: formatRupees(amountNow) }) : undefined}>
              <Input id="op-acres" type="number" inputMode="decimal" step="0.25" min={0} className="h-12 text-lg" value={acres} onChange={(e) => setAcres(e.target.value)} aria-invalid={!!errors.acres} />
            </Field>
            <PhotoInput value={endPhoto} onChange={setEndPhoto} label={t('op.endPhoto')} error={errors.endPhoto} />
          </fieldset>

          {offline ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <p className="mb-3 text-sm text-amber-950">{t('offline.finishHint')}</p>
              <Button size="xl" className="w-full" onClick={() => { if (checkFinish()) setScreenConfirm(true) }}><CheckCircle2 /> {t('op.finish')}</Button>
            </div>
          ) : !preview ? (
            <div className="rounded-xl border bg-card p-4">
              <Button size="xl" className="w-full" disabled={sendCode.isPending} onClick={() => { if (checkFinish()) sendCode.mutate() }}>
                {sendCode.isPending ? <Loader2 className="animate-spin" /> : <MessageSquareText />} {t('op.sendCode')}
              </Button>
              <button type="button" className="mt-3 w-full text-center text-sm text-primary underline" onClick={() => { if (checkFinish()) setScreenConfirm(true) }}>{t('op.noSignal')}</button>
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-4">
              <div className="mb-3 rounded-lg bg-accent p-3 text-sm">
                <div className="font-semibold">{t('op.billPreview', { amount: formatRupees(preview.amount) })}</div>
                <div className="text-muted-foreground">{t('op.codeSent', { name: job.farmerName?.split(' ')[0] ?? '' })}</div>
              </div>
              <Label htmlFor="op-otp" className="mb-1 block">{t('op.otpLabel')}</Label>
              <Input id="op-otp" inputMode="numeric" autoFocus maxLength={4} className="h-12 text-center font-mono text-2xl tracking-[0.5em]" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} aria-invalid={!!errors.otp} placeholder="••••" />
              {errors.otp && <p className="mt-1 text-sm text-destructive">{errors.otp}</p>}
              <Button size="xl" className="mt-3 w-full" disabled={confirmCode.isPending} onClick={() => { if (otp.length !== 4) return setErrors({ otp: t('op.errOtp') }); confirmCode.mutate() }}>
                {confirmCode.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {t('op.finish')}
              </Button>
              <div className="mt-3 flex justify-between text-sm">
                <button type="button" className="text-muted-foreground underline" onClick={() => setPreview(null)}>{t('op.resend')}</button>
                <button type="button" className="text-primary underline" onClick={() => setScreenConfirm(true)}>{t('op.noSignal')}</button>
              </div>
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
            <DialogDescription className="font-deva text-base">{t('op.farmerAskBody', { qty: String(qty), unit: unitLabel, amount: formatRupees(amountNow) })}</DialogDescription>
          </DialogHeader>
          {endPhoto && <img src={endPhoto} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />}
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button size="xl" className="w-full font-deva" disabled={onScreen.isPending} onClick={() => onScreen.mutate()}><ThumbsUp /> {t('op.farmerYes')}</Button>
            <Button size="lg" variant="outline" className="w-full font-deva" onClick={() => setScreenConfirm(false)}>{t('op.farmerNo')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5 block">{label}</Label>
      {children}
      {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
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
        {job.unit === 'HOUR' && job.meterStart != null && job.meterEnd != null
          ? <div>{t('op.trailMeter', { from: String(job.meterStart), to: String(job.meterEnd), qty: String(Math.round((job.meterEnd - job.meterStart) * 100) / 100), est: String(job.estQty) })}</div>
          : job.actualQty != null && <div>{t('op.trailQty', { qty: String(job.actualQty), est: String(job.estQty) })}</div>}
        {job.confirmedBy && <div>{t(job.confirmedBy === 'OTP' ? 'op.confirmedOtp' : 'op.confirmedScreen')}</div>}
        {(job.stuck ?? []).map((s, i) => <div key={i}>{t('op.trailStuck', { min: String(s.minutes), reason: s.reason })}</div>)}
      </div>
    </div>
  )
}
