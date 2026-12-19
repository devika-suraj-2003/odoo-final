import { toId } from '@/lib/utils'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { PhotoInput } from '@/components/PhotoInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'

export function DieselFill() {
  const { t } = useT()
  const machines = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  const [machineId, setMachineId] = useState('3')
  const [litres, setLitres] = useState('')
  const [amount, setAmount] = useState('')
  const [hours, setHours] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useMutation({
    mutationFn: () => api.op.diesel({ machineId: toId(machineId)!, litres: Number(litres), amount: Number(amount), engineHours: Number(hours), photo: photo! }),
    onError: (e) => toast.error(toApiError(e).error),
  })
  const engines = (machines.data ?? []).filter((m) => m.expectedLitresPerHour)
  const perLitre = Number(litres) > 0 && Number(amount) > 0 ? Number(amount) / Number(litres) : null

  const submit = () => {
    const e: Record<string, string> = {}
    if (!(Number(litres) > 0)) e.litres = t('diesel.errLitres')
    else if (Number(litres) > 400) e.litres = t('diesel.errTooMany')
    if (!(Number(amount) > 0)) e.amount = t('diesel.errAmount')
    if (!(Number(hours) > 0)) e.hours = t('diesel.errHours')
    if (!photo) e.photo = t('diesel.errPhoto')
    setErrors(e)
    if (!Object.keys(e).length) save.mutate()
  }

  if (save.data)
    return (
      <div className="space-y-4">
        {save.data.queued ? (
          <div className="rounded-xl bg-amber-50 p-5 text-amber-900">
            <CheckCircle2 className="size-8" />
            <div className="mt-2 text-lg font-semibold">{t('offline.dieselSaved')}</div>
            <p className="mt-1 text-sm">{t('offline.dieselLater')}</p>
          </div>
        ) : save.data.flagged ? (
          <div className="rounded-xl bg-amber-50 p-5 text-amber-900">
            <AlertTriangle className="size-8" />
            <div className="mt-2 text-lg font-semibold">{t('diesel.flagTitle')}</div>
            <p className="mt-1 text-sm">{t('diesel.flagBody', { litres, expected: String(save.data.expectedLitres) })}</p>
          </div>
        ) : (
          <div className="rounded-xl bg-green-600 p-5 text-white">
            <CheckCircle2 className="size-8" />
            <div className="mt-2 text-lg font-semibold">{t('diesel.okTitle')}</div>
            <p className="mt-1 text-sm opacity-90">{t('diesel.okBody', { expected: String(save.data.expectedLitres) })}</p>
          </div>
        )}
        <Button size="xl" variant="outline" className="w-full" onClick={() => { save.reset(); setLitres(''); setAmount(''); setHours(''); setPhoto(null) }}>{t('diesel.another')}</Button>
      </div>
    )

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold lg:text-2xl">{t('nav.dieselFill')}</h1>
      {/* Phone: one column. Laptop: the numbers on the left, the photo and Save on the right */}
      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-4 lg:rounded-xl lg:border lg:bg-card lg:p-6">
      <FormField label={t('nb.whichMachine')}>
        <Select value={machineId} onValueChange={setMachineId}>
          <SelectTrigger className="h-12"><SelectValue /></SelectTrigger>
          <SelectContent>{engines.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}</SelectContent>
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label={t('diesel.litres')} htmlFor="d-l" error={errors.litres}>
          <Input id="d-l" type="number" inputMode="decimal" className="h-12 text-lg" value={litres} onChange={(e) => setLitres(e.target.value)} aria-invalid={!!errors.litres} />
        </FormField>
        <FormField label={t('diesel.amount')} htmlFor="d-a" error={errors.amount} hint={perLitre ? t('diesel.perLitre', { rate: formatRupees(Math.round(perLitre)) }) : undefined}>
          <Input id="d-a" type="number" inputMode="numeric" className="h-12 text-lg" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errors.amount} />
        </FormField>
      </div>
      <FormField label={t('diesel.hours')} htmlFor="d-h" error={errors.hours} hint={t('diesel.hoursHint')}>
        <Input id="d-h" type="number" inputMode="decimal" className="h-12 text-lg" value={hours} onChange={(e) => setHours(e.target.value)} aria-invalid={!!errors.hours} />
      </FormField>
      </div>
      <div className="space-y-4">
      <PhotoInput value={photo} onChange={setPhoto} label={t('diesel.photo')} error={errors.photo} />
      <Button size="xl" className="w-full" onClick={submit} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} {t('common.save')}</Button>
      </div>
      </div>
    </div>
  )
}
