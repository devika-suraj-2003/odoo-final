import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { toast } from 'sonner'
import {
  Camera, CheckCircle2, Circle, Clock, IdCard, Loader2, MapPin, Pencil, Plus, ShieldCheck, Sprout, Trash2, Tractor, Wrench,
} from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, type FarmerField, type FarmerMe, type FieldInput, type Usage } from '@/api/farmerApi'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { StatCard } from '@/components/StatCard'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/I18nProvider'
import { formatMinutes } from '@/lib/duration'
import { cn } from '@/lib/utils'

export const initialsOf = (name?: string) => (name ?? '').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()

/** A square 256px JPEG from the middle of the photo: small enough to keep with the profile. */
function squarePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const side = Math.min(img.width, img.height)
      const c = document.createElement('canvas')
      c.width = c.height = 256
      c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256)
      URL.revokeObjectURL(img.src)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

/** 234123412346 → "2341 2341 2346" while typing */
const groupAadhaar = (v: string) => v.replace(/\D/g, '').slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 ')
const maskedAadhaar = (last4: string) => `XXXX XXXX ${last4}`
const when = (iso: string) => format(parseISO(iso), 'd MMM yyyy, h:mm a')

export function KisanProfile() {
  const { t } = useT()
  const qc = useQueryClient()
  const me = useQuery({ queryKey: ['kisan-me'], queryFn: farmerApi.me })
  const usage = useQuery({ queryKey: ['kisan-usage'], queryFn: farmerApi.usage, refetchInterval: 60_000 })
  const saved = (data: FarmerMe) => qc.setQueryData(['kisan-me'], data)
  const m = me.data

  if (!m) return <p className="text-muted-foreground">{me.isError ? toApiError(me.error).error : '…'}</p>

  const steps = [
    { done: Boolean(m.photo), label: t('prof.stepPhoto') },
    { done: Boolean(m.aadhaarLast4), label: t('prof.stepAadhaar') },
    { done: Boolean(m.address), label: t('prof.stepAddress') },
    { done: m.hasPassword, label: t('prof.stepPassword') },
  ]
  const percent = Math.round((steps.filter((s) => s.done).length / steps.length) * 100)
  const days = differenceInCalendarDays(new Date(), parseISO(m.createdAt))

  return (
    <div className="space-y-6">
      <PageHeader title={t('prof.title')} description={t('prof.sub')} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card className="items-center gap-4 p-6 text-center">
          <PhotoPicker farmer={m} onSaved={saved} />
          <div>
            <div className="text-xl font-semibold">{m.name}</div>
            <div className="text-sm text-muted-foreground">+91 {m.phone} · {m.village.name}</div>
            <div className="mt-1 text-xs text-muted-foreground">{t('prof.memberSince', { date: format(parseISO(m.createdAt), 'd MMM yyyy'), n: String(days) })}</div>
          </div>
          <div className="w-full rounded-xl border bg-white/60 p-4 text-left">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium">{t('prof.complete')}</span>
              <span className={cn('font-semibold tabular-nums', percent === 100 ? 'text-green-700' : 'text-amber-700')}>{percent}%</span>
            </div>
            <Progress value={percent} indicatorClassName={percent === 100 ? 'bg-green-600' : 'bg-amber-500'} />
            <ul className="mt-3 space-y-1.5 text-sm">
              {steps.map((s) => (
                <li key={s.label} className={cn('flex items-center gap-2', s.done ? 'text-green-800' : 'text-muted-foreground')}>
                  {s.done ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />} {s.label}
                </li>
              ))}
            </ul>
          </div>
        </Card>

        <DetailsForm farmer={m} onSaved={saved} />
      </div>

      <FieldsCard farmer={m} onSaved={saved} />
      <UsageCard usage={usage} />
    </div>
  )
}

function PhotoPicker({ farmer, onSaved }: { farmer: FarmerMe; onSaved: (m: FarmerMe) => void }) {
  const { t } = useT()
  const ref = useRef<HTMLInputElement>(null)
  const save = useMutation({
    mutationFn: (photo: string | null) => farmerApi.updateProfile({ photo }),
    onSuccess: (data, photo) => { onSaved(data); toast.success(photo ? t('prof.photoSaved') : t('prof.photoRemoved')) },
    onError: (err) => toast.error(toApiError(err).error),
  })
  return (
    <div className="flex flex-col items-center gap-2">
      <input ref={ref} type="file" accept="image/*" className="hidden" aria-label={t('prof.changePhoto')}
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) save.mutate(await squarePhoto(f)) }} />
      <button type="button" onClick={() => ref.current?.click()} className="group relative rounded-full ring-4 ring-white shadow-lg" aria-label={t('prof.changePhoto')}>
        <Avatar className="size-28">
          {farmer.photo && <AvatarImage src={farmer.photo} alt={farmer.name} />}
          <AvatarFallback className="bg-green-100 text-3xl font-semibold text-green-800">{initialsOf(farmer.name)}</AvatarFallback>
        </Avatar>
        <span className="absolute right-0 bottom-0 grid size-9 place-items-center rounded-full bg-primary text-white shadow-md transition-transform group-hover:scale-105">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
        </span>
      </button>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => ref.current?.click()}>{farmer.photo ? t('prof.changePhoto') : t('prof.addPhoto')}</Button>
        {farmer.photo && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => save.mutate(null)}>{t('prof.removePhoto')}</Button>}
      </div>
    </div>
  )
}

function DetailsForm({ farmer, onSaved }: { farmer: FarmerMe; onSaved: (m: FarmerMe) => void }) {
  const { t } = useT()
  const [name, setName] = useState(farmer.name)
  const [address, setAddress] = useState(farmer.address ?? '')
  const [aadhaar, setAadhaar] = useState('')
  const [editAadhaar, setEditAadhaar] = useState(!farmer.aadhaarLast4)
  const [errors, setErrors] = useState<Record<string, string>>({})
  useEffect(() => { setName(farmer.name); setAddress(farmer.address ?? '') }, [farmer.name, farmer.address])

  const save = useMutation({
    mutationFn: () => farmerApi.updateProfile({
      name: name.trim(),
      address: address.trim() || null,
      ...(editAadhaar && aadhaar && { aadhaar: aadhaar.replace(/\s/g, '') }),
    }),
    onSuccess: (data) => { onSaved(data); setAadhaar(''); setEditAadhaar(!data.aadhaarLast4); toast.success(t('prof.saved')) },
    onError: (err) => {
      const e = toApiError(err)
      if (e.details && 'aadhaar' in e.details) setErrors({ aadhaar: t('prof.aadhaarInvalid') })
      else toast.error(e.error)
    },
  })
  const removeAadhaar = useMutation({
    mutationFn: () => farmerApi.updateProfile({ aadhaar: null }),
    onSuccess: (data) => { onSaved(data); setEditAadhaar(true); toast.success(t('prof.saved')) },
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (name.trim().length < 2) next.name = t('prof.nameShort')
    const digits = aadhaar.replace(/\s/g, '')
    if (editAadhaar && digits && digits.length !== 12) next.aadhaar = t('prof.aadhaar12')
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  return (
    <Card className="gap-5 p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><IdCard className="size-5 text-green-700" /> {t('prof.details')}</h2>
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="prof-name" className="mb-1.5 block">{t('prof.name')}</Label>
            <Input id="prof-name" className="h-11" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name}</p>}
          </div>
          <div>
            <Label htmlFor="prof-phone" className="mb-1.5 block">{t('prof.phone')}</Label>
            <Input id="prof-phone" className="h-11" value={`+91 ${farmer.phone}`} disabled />
          </div>
        </div>

        <div>
          <Label htmlFor="prof-aadhaar" className="mb-1.5 block">{t('prof.aadhaar')}</Label>
          {editAadhaar ? (
            <Input id="prof-aadhaar" className="h-11 font-mono tracking-wider" inputMode="numeric" autoComplete="off" placeholder="1234 5678 9012"
              value={aadhaar} onChange={(e) => { setAadhaar(groupAadhaar(e.target.value)); setErrors((x) => ({ ...x, aadhaar: '' })) }} aria-invalid={!!errors.aadhaar} />
          ) : (
            <div className="flex h-11 items-center justify-between rounded-md border bg-white/60 px-3">
              <span className="flex items-center gap-2 font-mono tracking-wider"><ShieldCheck className="size-4 text-green-700" /> {maskedAadhaar(farmer.aadhaarLast4!)}</span>
              <span className="flex gap-1">
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditAadhaar(true)}><Pencil className="size-3.5" /> {t('prof.change')}</Button>
                <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={removeAadhaar.isPending} onClick={() => removeAadhaar.mutate()}>{t('prof.remove')}</Button>
              </span>
            </div>
          )}
          {errors.aadhaar ? <p className="mt-1 text-sm text-destructive">{errors.aadhaar}</p> : <p className="mt-1 text-xs text-muted-foreground">{t('prof.aadhaarHint')}</p>}
        </div>

        <div>
          <Label htmlFor="prof-address" className="mb-1.5 flex items-center gap-1.5"><MapPin className="size-4" /> {t('prof.address')}</Label>
          <Textarea id="prof-address" rows={3} maxLength={300} placeholder={t('prof.addressHint')} value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} {t('prof.save')}</Button>
        </div>
      </form>
    </Card>
  )
}

const cropLabel = (f: FarmerField, t: (k: string) => string) => (f.crop === 'OTHER' && f.cropName ? f.cropName : t(`crop.${f.crop}`))

function FieldsCard({ farmer, onSaved }: { farmer: FarmerMe; onSaved: (m: FarmerMe) => void }) {
  const { t } = useT()
  const [editing, setEditing] = useState<FarmerField | 'new' | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const remove = useMutation({
    mutationFn: farmerApi.deleteField,
    onSuccess: (data) => { onSaved(data); setRemoving(null); toast.success(t('prof.fieldRemoved')) },
    onError: (err) => { setRemoving(null); toast.error(toApiError(err).error) },
  })
  const total = farmer.fields.reduce((n, f) => n + Number(f.acres), 0)

  return (
    <Card className="gap-0 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Sprout className="size-5 text-green-700" /> {t('kisan.myFields')}</h2>
          <p className="text-sm text-muted-foreground">{t('prof.fieldsSum', { n: String(farmer.fields.length), acres: String(Math.round(total * 100) / 100) })}</p>
        </div>
        <Button onClick={() => setEditing('new')}><Plus /> {t('prof.addField')}</Button>
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {farmer.fields.map((f) => (
          <div key={f.id} className="rounded-xl border bg-white/70 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">{f.name}</div>
                <div className="text-sm text-muted-foreground">{f.villageName}</div>
              </div>
              <Badge variant="secondary" className="shrink-0">{cropLabel(f, t)}</Badge>
            </div>
            <div className="mt-3 text-2xl font-semibold tabular-nums">{Number(f.acres)} <span className="text-sm font-normal text-muted-foreground">{t('kisan.acres')}</span></div>
            {f.enteredUnit === 'BIGHA' && <div className="text-xs text-muted-foreground">{t('prof.asBigha', { n: String(Number(f.enteredValue)) })}</div>}
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(f)}><Pencil className="size-3.5" /> {t('prof.edit')}</Button>
              {removing === f.id ? (
                <>
                  <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(f.id)}>{t('prof.removeYes')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>{t('kisan.cancelNo')}</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" className="text-destructive" disabled={farmer.fields.length <= 1} title={farmer.fields.length <= 1 ? t('prof.keepOne') : undefined} onClick={() => setRemoving(f.id)}>
                  <Trash2 className="size-3.5" /> {t('prof.remove')}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {editing && <FieldDialog field={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(d) => { onSaved(d); setEditing(null) }} />}
    </Card>
  )
}

const HOME_VILLAGE = '__home'
const NEW_VILLAGE = '__new'

function FieldDialog({ field, onClose, onSaved }: { field: FarmerField | null; onClose: () => void; onSaved: (m: FarmerMe) => void }) {
  const { t } = useT()
  const [name, setName] = useState(field?.name ?? '')
  const [value, setValue] = useState(field ? String(Number(field.enteredValue ?? field.acres)) : '')
  const [unit, setUnit] = useState<FieldInput['unit']>(field?.enteredUnit ?? 'ACRE')
  const [crop, setCrop] = useState<FieldInput['crop']>(field?.crop ?? 'SOYBEAN')
  const [cropName, setCropName] = useState(field?.cropName ?? '')
  // '' = my own village, NEW = a village typed in that is not in the list
  const [villageId, setVillageId] = useState(field?.villageId ?? '')
  const [newVillage, setNewVillage] = useState('')
  const villages = useQuery({ queryKey: ['farmer-villages'], queryFn: farmerApi.villages, staleTime: 300_000 })
  const [errors, setErrors] = useState<Record<string, string>>({})

  const save = useMutation({
    mutationFn: () => {
      const input: FieldInput = {
        name: name.trim(), value: Number(value), unit, crop, cropName: crop === 'OTHER' ? cropName.trim() : null,
        ...(villageId === NEW_VILLAGE ? { newVillage: newVillage.trim() } : villageId ? { villageId } : {}),
      }
      return field ? farmerApi.updateField(field.id, input) : farmerApi.addField(input)
    },
    onSuccess: (data) => { toast.success(field ? t('prof.fieldSaved') : t('prof.fieldAdded')); onSaved(data) },
    onError: (err) => toast.error(toApiError(err).error),
  })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = t('prof.fieldNameNeeded')
    if (!(Number(value) > 0)) next.value = t('prof.sizeNeeded')
    if (crop === 'OTHER' && cropName.trim().length < 2) next.cropName = t('prof.cropNeeded')
    if (villageId === NEW_VILLAGE && newVillage.trim().length < 2) next.village = t('prof.villageNeeded')
    setErrors(next)
    if (!Object.keys(next).length) save.mutate()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{field ? t('prof.editField') : t('prof.addField')}</DialogTitle>
          <DialogDescription>{t('prof.fieldHint')}</DialogDescription>
        </DialogHeader>
        <form id="field-form" onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="fld-name" className="mb-1.5 block">{t('prof.fieldName')}</Label>
            <Input id="fld-name" className="h-11" maxLength={40} placeholder={t('prof.fieldNameHint')} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name}</p>}
          </div>
          <div>
            <Label className="mb-1.5 block">{t('prof.village')}</Label>
            <Select value={villageId || HOME_VILLAGE} onValueChange={(v) => setVillageId(v === HOME_VILLAGE ? '' : v)}>
              <SelectTrigger className="h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={HOME_VILLAGE}>{t('prof.myVillage')}</SelectItem>
                {(villages.data ?? []).map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}
                <SelectItem value={NEW_VILLAGE}>{t('prof.otherVillage')}</SelectItem>
              </SelectContent>
            </Select>
            {villageId === NEW_VILLAGE && (
              <Input className="mt-2 h-11" maxLength={40} placeholder={t('prof.newVillageHint')} value={newVillage} onChange={(e) => setNewVillage(e.target.value)} aria-label={t('prof.otherVillage')} aria-invalid={!!errors.village} />
            )}
            {errors.village && <p className="mt-1 text-sm text-destructive">{errors.village}</p>}
          </div>
          <div>
            <Label htmlFor="fld-size" className="mb-1.5 block">{t('prof.size')}</Label>
            <div className="flex gap-2">
              <Input id="fld-size" className="h-11 flex-1" type="number" inputMode="decimal" min={0} step="0.25" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!errors.value} />
              <div className="flex rounded-md border p-0.5" role="group" aria-label={t('prof.unit')}>
                {(['ACRE', 'BIGHA'] as const).map((u) => (
                  <button key={u} type="button" onClick={() => setUnit(u)} aria-pressed={unit === u}
                    className={cn('rounded px-3 text-sm font-medium transition-colors', unit === u ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                    {t(u === 'ACRE' ? 'prof.acre' : 'prof.bigha')}
                  </button>
                ))}
              </div>
            </div>
            {errors.value && <p className="mt-1 text-sm text-destructive">{errors.value}</p>}
          </div>
          <div>
            <Label className="mb-1.5 block">{t('kisan.crop')}</Label>
            <Select value={crop} onValueChange={(v) => setCrop(v as FieldInput['crop'])}>
              <SelectTrigger className="h-11 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['SOYBEAN', 'WHEAT', 'OTHER'] as const).map((c) => <SelectItem key={c} value={c}>{t(`crop.${c}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {crop === 'OTHER' && (
            <div>
              <Label htmlFor="fld-crop" className="mb-1.5 block">{t('kisan.cropName')}</Label>
              <Input id="fld-crop" className="h-11" maxLength={40} placeholder={t('kisan.cropNameHint')} value={cropName} onChange={(e) => setCropName(e.target.value)} aria-invalid={!!errors.cropName} />
              {errors.cropName && <p className="mt-1 text-sm text-destructive">{errors.cropName}</p>}
            </div>
          )}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="field-form" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} {t('prof.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function UsageCard({ usage }: { usage: UseQueryResult<Usage> }) {
  const { t } = useT()
  const u = usage.data
  return (
    <div className="space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Clock className="size-5 text-green-700" /> {t('prof.usage')}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t('prof.machineTime')} value={u ? formatMinutes(u.machineMinutes, t) : '…'} icon={Tractor} tone="amber" hint={u ? t('prof.jobsN', { n: String(u.machines.length) }) : undefined} />
        <StatCard label={t('prof.toolTime')} value={u ? formatMinutes(u.toolMinutes, t) : '…'} icon={Wrench} tone="sky" hint={u ? t('prof.loansN', { n: String(u.tools.length) }) : undefined} />
        <StatCard label={t('prof.withDharti')} value={u ? t('dur.days', { n: String(Math.max(0, differenceInCalendarDays(new Date(), parseISO(u.memberSince)))) }) : '…'} icon={Sprout} tone="green" hint={u ? t('prof.since', { date: format(parseISO(u.memberSince), 'd MMM yyyy') }) : undefined} />
      </div>

      <Card className="gap-0 overflow-x-auto p-0">
        <div className="border-b px-5 py-3 font-semibold">{t('prof.machinesUsed')}</div>
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t('kisan.machine')}</th>
              <th className="px-4 py-2.5 font-medium">{t('kisan.field')}</th>
              <th className="px-4 py-2.5 font-medium">{t('prof.taken')}</th>
              <th className="px-4 py-2.5 font-medium">{t('prof.returned')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{t('prof.timeUsed')}</th>
            </tr>
          </thead>
          <tbody>
            {u?.machines.length === 0 && <tr><td colSpan={5} className="px-4 py-5 text-muted-foreground">{t('prof.noMachines')}</td></tr>}
            {u?.machines.map((r) => (
              <tr key={r.bookingId} className="border-b last:border-0">
                <td className="px-4 py-3"><span className="flex items-center gap-2 font-medium whitespace-nowrap"><MachineIcon type={r.machineType} className="size-7" /> {t(`machine.${r.machineType}`)} <span className="font-mono text-xs text-muted-foreground">#{r.token}</span></span></td>
                <td className="px-4 py-3">{r.fieldName}</td>
                <td className="px-4 py-3 whitespace-nowrap">{when(r.takenAt)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{r.returnedAt ? when(r.returnedAt) : <Badge className="bg-amber-100 text-amber-900">{t('prof.running')}</Badge>}</td>
                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{formatMinutes(r.minutes, t)}{r.stuckMinutes > 0 && <div className="text-xs font-normal text-muted-foreground">{t('prof.stuck', { min: String(r.stuckMinutes) })}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="gap-0 overflow-x-auto p-0">
        <div className="border-b px-5 py-3 font-semibold">{t('prof.toolsUsed')}</div>
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t('prof.tool')}</th>
              <th className="px-4 py-2.5 font-medium">{t('prof.taken')}</th>
              <th className="px-4 py-2.5 font-medium">{t('prof.due')}</th>
              <th className="px-4 py-2.5 font-medium">{t('prof.returned')}</th>
              <th className="px-4 py-2.5 text-right font-medium">{t('prof.timeUsed')}</th>
            </tr>
          </thead>
          <tbody>
            {u?.tools.length === 0 && <tr><td colSpan={5} className="px-4 py-5 text-muted-foreground">{t('prof.noTools')}</td></tr>}
            {u?.tools.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium whitespace-nowrap">{t(`prof.toolType.${r.toolType}`)} <span className="font-mono text-xs text-muted-foreground">{r.toolCode}</span></td>
                <td className="px-4 py-3 whitespace-nowrap">{when(r.takenAt)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{when(r.dueAt)}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {r.returnedAt ? when(r.returnedAt) : <Badge className="bg-amber-100 text-amber-900">{t('prof.withYou')}</Badge>}
                  {r.late && <Badge className="ml-1.5 bg-rose-100 text-rose-800">{t('prof.late')}</Badge>}
                </td>
                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{formatMinutes(r.minutes, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
