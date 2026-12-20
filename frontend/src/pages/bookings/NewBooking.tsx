import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { addDays, format } from 'date-fns'
import { toast } from 'sonner'
import { AlertTriangle, CalendarClock, CheckCircle2, CloudRain, Loader2, Search, UserPlus } from 'lucide-react'
import { api, toApiError, type BookingMessage, type FreeSlot, type Clash, type NewBooking as NewBookingInput } from '@/api/api'
import { FormField } from '@/components/FormField'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { ReliabilityBadge } from '@/components/ReliabilityBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useT } from '@/i18n/I18nProvider'
import { NEEDS_TRACTOR, RAIN_THRESHOLD_MM, workHours } from '@/lib/booking'
import { formatAcres, formatRupees, PHONE_REGEX } from '@/lib/units'
import { cn, toId } from '@/lib/utils'
import { fleetType, isHourly, type Id, STANDARD_RATES, type Farmer, type Field, type MachineType } from '@/types'
import { AddFarmerDialog } from '@/pages/farmers/AddFarmerDialog'
import { BookingDoneDialog } from './BookingDoneDialog'
import { VoiceBooking } from './VoiceBooking'
import type { VoiceResult } from '@/lib/voice'

const TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'TRACTOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']
type Line = { farmer: Farmer; field: Field }

export function NewBooking() {
  const { t } = useT()
  const [params] = useSearchParams()
  const paramFarmer = toId(params.get('farmer')) ?? null
  const requestId = toId(params.get('request')) ?? null
  const [phone, setPhone] = useState(params.get('phone') ?? '')
  const [wholeGroup, setWholeGroup] = useState(false)
  const [picked, setPicked] = useState<Set<Id>>(new Set())
  const [qtyEdit, setQtyEdit] = useState<Record<Id, string>>({})
  const [type, setType] = useState<MachineType>('TRACTOR_ROTAVATOR')
  const [machineId, setMachineId] = useState('')
  const [tractorId, setTractorId] = useState('')
  const [operatorId, setOperatorId] = useState('')
  const [when, setWhen] = useState<'time' | 'rain'>('time')
  const [date, setDate] = useState(format(addDays(new Date(), 1), 'yyyy-MM-dd'))
  const [time, setTime] = useState('')
  const [override, setOverride] = useState(false)
  const [customRate, setCustomRate] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<BookingMessage[] | null>(null)
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()

  // Farmer: typed phone wins, otherwise the one passed in the link.
  const phoneValid = PHONE_REGEX.test(phone)
  const byPhone = useQuery({ queryKey: ['farmer-phone', phone], queryFn: () => api.farmers.byPhone(phone), enabled: phoneValid })
  const farmerId = phoneValid ? byPhone.data?.id : phone === '' ? paramFarmer : undefined
  const detail = useQuery({ queryKey: ['farmer', farmerId], queryFn: () => api.farmers.get(farmerId!), enabled: !!farmerId })
  const farmer = detail.data
  const group = farmer?.group ?? null
  const members = useQuery({ queryKey: ['group-members', group?.id], queryFn: () => api.groups.members(group!.id), enabled: !!group && wholeGroup })

  const machines = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  const operators = useQuery({ queryKey: ['operators'], queryFn: api.operators.list })
  const rain = useQuery({ queryKey: ['rain'], queryFn: api.rain.totals })
  const districts = useQuery({ queryKey: ['districts'], queryFn: api.districts.list })

  // All fields that can be ticked: the farmer's own, or the whole group's.
  const allLines: Line[] = useMemo(() => {
    if (!farmer) return []
    if (wholeGroup && members.data) return members.data.flatMap((m) => m.fields.map((field) => ({ farmer: m.farmer, field })))
    return farmer.fields.map((field) => ({ farmer, field }))
  }, [farmer, wholeGroup, members.data])
  const lines = allLines.filter((l) => picked.has(l.field.id))

  const std = STANDARD_RATES[type]
  const unit = isHourly(type) ? 'HOUR' : 'ACRE'
  const groupRate = group?.rates[type]
  const baseRate = groupRate ?? std.rate
  const rate = override && Number(customRate) > 0 ? Number(customRate) : baseRate
  const qtyFor = (l: Line) => (qtyEdit[l.field.id] !== undefined ? Number(qtyEdit[l.field.id]) || 0 : l.field.acres)
  const total = lines.reduce((s, l) => s + qtyFor(l) * rate, 0)
  const needsTractor = NEEDS_TRACTOR.includes(type)
  const free = (machines.data ?? []).filter((m) => m.status !== 'BROKEN')
  const ofType = free.filter((m) => m.type === fleetType(type))
  const tractors = free.filter((m) => m.type === 'TRACTOR_ROTAVATOR')
  const broken = (machines.data ?? []).filter((m) => m.type === fleetType(type) && m.status === 'BROKEN')

  // Free start times for the first field's village: only these are offered, so a booked time can't be picked.
  const slotDay = when === 'time' && lines.length > 0 ? date : ''
  const freeSlots = useQuery({
    queryKey: ['free-slots', type, slotDay, lines[0]?.field.villageId, lines[0] ? qtyFor(lines[0]) : 0],
    queryFn: () => api.bookings.freeSlots({ machineType: type, date: slotDay, villageId: lines[0]!.field.villageId, estQty: Math.max(0.5, qtyFor(lines[0]!)) }),
    enabled: !!slotDay && !!lines[0],
  })
  const pickSlot = (s: FreeSlot) => {
    setTime(format(new Date(s.start), 'HH:mm'))
    if (s.machine) setMachineId(String(s.machine.id))
    setTractorId(s.tractor ? String(s.tractor.id) : '')
    if (s.operator) setOperatorId(String(s.operator.id))
  }

  const startIso = when === 'time' && date && time ? new Date(`${date}T${time}`).toISOString() : null
  const input: NewBookingInput = {
    lines: lines.map((l) => ({ farmerId: l.farmer.id, fieldId: l.field.id, qty: qtyFor(l) })),
    machineType: type, unit, rate,
    machineId: toId(machineId) ?? null, tractorId: needsTractor ? toId(tractorId) ?? null : null, operatorId: toId(operatorId) ?? null,
    start: startIso, priceOverrideReason: override ? reason.trim() || null : null, groupId: wholeGroup ? group?.id : null, requestId,
  }
  const canCheck = when === 'time' && lines.length > 0 && !!input.machineId && !!startIso
  const clashQ = useQuery({ queryKey: ['clash', input], queryFn: () => api.bookings.check(input), enabled: canCheck, placeholderData: keepPreviousData })
  const clash: Clash | null = canCheck ? clashQ.data ?? null : null

  const districtOf = (l: Line) => districts.data?.find((d) => d.id === l.field.districtId)
  const rainFor = (districtId?: Id) => rain.data?.find((r) => r.districtId === districtId)
  const firstDistrict = lines[0] ? districtOf(lines[0]) : undefined
  const firstRain = rainFor(firstDistrict?.id)

  const create = useMutation({
    mutationFn: () => api.bookings.create(input),
    onSuccess: (r) => setDone(r.messages),
    onError: (e) => {
      const err = toApiError(e)
      toast.error(err.status === 409 ? t('nb.clashToast') : err.error)
    },
  })

  const submit = () => {
    const e: Record<string, string> = {}
    if (!farmer) e.farmer = t('nb.errFarmer')
    if (lines.length === 0) e.fields = t('nb.errFields')
    if (lines.some((l) => qtyFor(l) <= 0)) e.fields = t('nb.errQty')
    if (when === 'time') {
      if (!machineId) e.machine = t('nb.errMachine')
      if (needsTractor && !tractorId) e.tractor = t('nb.errTractor')
      if (!operatorId) e.operator = t('nb.errOperator')
      if (!startIso) e.time = t('nb.errTime')
      else if (new Date(startIso) < new Date()) e.time = t('nb.errPast')
    }
    if (override && !(Number(customRate) > 0)) e.rate = t('nb.errRate')
    if (override && reason.trim().length < 3) e.reason = t('nb.errReason')
    setErrors(e)
    if (Object.keys(e).length) return toast.error(t('nb.fixErrors'))
    if (clash) return toast.error(t('nb.clashToast'))
    create.mutate()
  }

  // Voice booking fills the form; fields, machine and operator are picked once the data arrives.
  const voicePending = useRef(false)
  const applyVoice = (r: VoiceResult) => {
    if (r.phone) { setPhone(r.phone); setPicked(new Set()); setWholeGroup(false) }
    if (r.type) { setType(r.type); setMachineId(''); setTractorId('') }
    if (r.afterRain) setWhen('rain')
    else if (r.date || r.time) { setWhen('time'); if (r.date) setDate(r.date); if (r.time) setTime(r.time) }
    voicePending.current = true
  }
  useEffect(() => {
    if (!voicePending.current || !farmer || allLines.length === 0) return
    setPicked(new Set(allLines.filter((l) => l.farmer.id === farmer.id).map((l) => l.field.id)))
    if (!machineId && ofType[0]) setMachineId(String(ofType[0].id))
    if (needsTractor && !tractorId && tractors[0]) setTractorId(String(tractors[0].id))
    if (!operatorId && operators.data?.[0]) setOperatorId(String(operators.data[0].id))
    voicePending.current = false
  }, [farmer, allLines, ofType, tractors, needsTractor, machineId, tractorId, operatorId, operators.data])

  const toggle = (id: Id) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const reset = () => { setDone(null); setPicked(new Set()); setPhone(''); setQtyEdit({}); setWholeGroup(false); setMachineId(''); setTractorId(''); setOverride(false); setReason(''); setCustomRate('') }

  return (
    <div>
      <PageHeader title={t('nav.newBooking')} description={t('nb.hint')} />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <VoiceBooking onApply={applyVoice} autoStart={params.get('voice') === '1'} />

          {/* 1. Farmer */}
          <Step n={1} title={t('nb.farmer')}>
            <div className="relative max-w-sm">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '')); setPicked(new Set()); setWholeGroup(false) }} inputMode="numeric" maxLength={10}
                placeholder={farmer && !phone ? farmer.phone : t('nb.phonePlaceholder')} aria-label={t('login.phone')} aria-invalid={!!errors.farmer} />
            </div>
            {errors.farmer && !farmer && <p className="mt-1.5 text-sm text-destructive">{errors.farmer}</p>}
            {phoneValid && byPhone.data === null && (
              <div className="mt-3 flex items-center gap-3 rounded-lg border border-dashed p-3 text-sm">
                <UserPlus className="size-4 text-muted-foreground" />
                <span className="flex-1">{t('nb.notFound')}</span>
                <Button size="sm" variant="outline" onClick={() => setAdding(true)}>{t('farmer.add')}</Button>
              </div>
            )}
            {(byPhone.isFetching || detail.isFetching) && !farmer && <Loader2 className="mt-3 size-4 animate-spin text-muted-foreground" />}
            {farmer && (
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-accent/60 p-3 text-sm">
                <div className="font-medium text-foreground">{farmer.name}</div>
                <div className="text-muted-foreground">{farmer.villageName}</div>
                <ReliabilityBadge score={farmer.reliabilityScore} />
                {(farmer.balance ?? 0) > 0 && <div className={cn('font-medium', (farmer.balance ?? 0) > 10000 ? 'text-red-600' : 'text-amber-700')}>{t('nb.owes', { amount: formatRupees(farmer.balance ?? 0) })}</div>}
              </div>
            )}
          </Step>

          {/* 2. Fields */}
          <Step n={2} title={wholeGroup ? t('nb.groupFields') : t('nb.fields')} hint={t('nb.fieldsHint')}>
            {!farmer && <p className="text-sm text-muted-foreground">{t('nb.pickFarmerFirst')}</p>}
            {farmer && allLines.length === 0 && (
              <p className="text-sm text-muted-foreground">{t('farmer.noFields')} <Link className="text-primary underline" to={`/farmers/${farmer.id}?addField=1`}>{t('field.add')}</Link></p>
            )}
            <div className="grid gap-2">
              {allLines.map((l) => {
                const on = picked.has(l.field.id)
                return (
                  <div key={l.field.id} className={cn('flex flex-wrap items-center gap-3 rounded-lg border p-3 transition-colors', on ? 'border-primary bg-accent/50' : 'hover:bg-muted/50')}>
                    <label className="flex flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="size-4 accent-green-600" checked={on} onChange={() => toggle(l.field.id)} />
                      <div>
                        <div className="text-sm font-medium">{wholeGroup && `${l.farmer.name} · `}{l.field.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {l.field.enteredValue} {t(l.field.enteredUnit === 'BIGHA' ? 'field.bigha' : 'field.acre')} = {formatAcres(l.field.acres)} · {t(`crop.${l.field.crop}`)} · {districtOf(l)?.name}
                        </div>
                      </div>
                    </label>
                    {on && (
                      <div className="flex items-center gap-2 text-sm">
                        <Input className="h-8 w-20" type="number" min={0} step="0.5" value={qtyEdit[l.field.id] ?? String(l.field.acres)} onChange={(e) => setQtyEdit((q) => ({ ...q, [l.field.id]: e.target.value }))} aria-label={t('nb.qty')} />
                        <span className="text-muted-foreground">{unit === 'HOUR' ? t('nb.hours') : t('nb.acres')}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {errors.fields && <p className="mt-1.5 text-sm text-destructive">{errors.fields}</p>}
          </Step>

          {/* 3. Machine */}
          <Step n={3} title={t('nb.machine')}>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {TYPES.map((m) => (
                <button key={m} type="button" aria-pressed={type === m} onClick={() => { setType(m); setMachineId(''); setTractorId('') }}
                  className={cn('flex items-center gap-2.5 rounded-lg border p-3 text-left text-sm transition-colors', type === m ? 'border-primary bg-accent font-medium' : 'hover:bg-muted/50')}>
                  <MachineIcon type={m} className="size-8" />
                  <span>
                    {t(`machine.${m}`)}
                    <span className="block text-xs font-normal text-muted-foreground">{formatRupees(STANDARD_RATES[m].rate)}/{t(isHourly(m) ? 'unit.hr' : 'unit.acre')}</span>
                  </span>
                </button>
              ))}
            </div>
            {needsTractor && <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700"><AlertTriangle className="size-3.5" /> {t('nb.needsTractor')}</p>}
            {broken.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('nb.inRepair', { names: broken.map((b) => b.name).join(', ') })}</p>}
            {when === 'time' && (
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <FormField label={t('nb.whichMachine')} error={errors.machine}>
                  <Select value={machineId} onValueChange={setMachineId}>
                    <SelectTrigger aria-invalid={!!errors.machine}><SelectValue placeholder={t('nb.pick')} /></SelectTrigger>
                    <SelectContent>{ofType.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormField>
                {needsTractor && (
                  <FormField label={t('nb.tractor')} error={errors.tractor}>
                    <Select value={tractorId} onValueChange={setTractorId}>
                      <SelectTrigger aria-invalid={!!errors.tractor}><SelectValue placeholder={t('nb.pick')} /></SelectTrigger>
                      <SelectContent>{tractors.map((m) => <SelectItem key={m.id} value={String(m.id)}>{m.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </FormField>
                )}
                <FormField label={t('nb.operator')} error={errors.operator}>
                  <Select value={operatorId} onValueChange={setOperatorId}>
                    <SelectTrigger aria-invalid={!!errors.operator}><SelectValue placeholder={t('nb.pick')} /></SelectTrigger>
                    <SelectContent>{(operators.data ?? []).map((o) => <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>)}</SelectContent>
                  </Select>
                </FormField>
              </div>
            )}
          </Step>

          {/* 4. When */}
          <Step n={4} title={t('nb.when')}>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice on={when === 'time'} onClick={() => setWhen('time')} icon={CalendarClock} title={t('nb.fixedTime')} sub={t('nb.fixedTimeHint')} />
              <Choice on={when === 'rain'} onClick={() => setWhen('rain')} icon={CloudRain} title={t('nb.waitRain')} sub={t('nb.waitRainHint', { mm: String(RAIN_THRESHOLD_MM) })} />
            </div>
            {when === 'time' ? (
              <>
              <div className="mt-4 grid max-w-md grid-cols-2 gap-4">
                <FormField label={t('nb.date')} htmlFor="nb-date" error={errors.time}>
                  <Input id="nb-date" type="date" value={date} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.time} />
                </FormField>

              </div>
              <div className="mt-4">
                <div className="mb-1.5 text-sm font-medium">{t('nb.freeTimes')}</div>
                {!lines.length ? (
                  <p className="text-sm text-muted-foreground">{t('nb.summaryEmpty')}</p>
                ) : freeSlots.isLoading ? (
                  <p className="text-sm text-muted-foreground">…</p>
                ) : freeSlots.data?.length ? (
                  <>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={t('nb.freeTimes')}>
                      {freeSlots.data.map((s) => {
                        const hm = format(new Date(s.start), 'HH:mm')
                        const on = time === hm
                        return (
                          <button key={s.start} type="button" aria-pressed={on} onClick={() => pickSlot(s)} title={[s.machine?.name, s.tractor?.name, s.operator?.name].filter(Boolean).join(' · ')}
                            className={cn('h-9 min-w-20 rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors', on ? 'border-primary bg-primary text-primary-foreground' : 'border-green-600/30 bg-green-50 text-green-900 hover:bg-green-100')}>
                            {format(new Date(s.start), 'h:mm a')}
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{t('nb.onlyFree')}</p>
                  </>
                ) : (
                  <p className="text-sm text-amber-800">{t('nb.noFreeTimes')}</p>
                )}
              </div>
              </>
            ) : (
              <div className="mt-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-900">
                {firstRain && firstDistrict
                  ? t('nb.rainNow', { district: firstDistrict.name, mm: String(firstRain.mm), need: String(RAIN_THRESHOLD_MM) })
                  : t('nb.rainPickField')}
              </div>
            )}
          </Step>
        </div>

        {/* Summary */}
        <Card className="gap-0 py-0 lg:sticky lg:top-20">
          <div className="border-b p-5">
            <div className="text-sm font-medium text-muted-foreground">{t('nb.summary')}</div>
            <div className="mt-1 text-3xl font-semibold tracking-tight">{formatRupees(total)}</div>
            <div className="text-xs text-muted-foreground">{t('nb.noGst')}</div>
          </div>
          <div className="space-y-2 p-5 text-sm">
            {lines.length === 0 && <p className="text-muted-foreground">{t('nb.summaryEmpty')}</p>}
            {lines.map((l) => (
              <div key={l.field.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{wholeGroup ? l.farmer.name : l.field.name}</span>
                <span className="shrink-0 text-muted-foreground">{qtyFor(l)} × {formatRupees(rate)}</span>
              </div>
            ))}
            {lines.length > 0 && when === 'time' && (
              <div className="pt-1 text-xs text-muted-foreground">
                {t('nb.blocks', { hours: String(Math.round(lines.reduce((s, l) => s + workHours(type, unit, qtyFor(l)), 0) * 10) / 10) })}
              </div>
            )}
          </div>

          <div className="space-y-3 border-t p-5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t('nb.rate')}</span>
              <span>
                <span className="font-medium">{formatRupees(rate)}/{t(unit === 'HOUR' ? 'unit.hr' : 'unit.acre')}</span>
              </span>
            </div>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-4 accent-green-600" checked={override} onChange={(e) => setOverride(e.target.checked)} />
              {t('nb.changePrice')}
            </label>
            {override && (
              <div className="grid gap-3">
                <FormField label={t('nb.newRate')} htmlFor="nb-rate" error={errors.rate}>
                  <Input id="nb-rate" type="number" min={1} value={customRate} onChange={(e) => setCustomRate(e.target.value)} aria-invalid={!!errors.rate} />
                </FormField>
                <FormField label={t('nb.reason')} htmlFor="nb-reason" error={errors.reason} hint={t('nb.reasonHint')}>
                  <Input id="nb-reason" value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={!!errors.reason} />
                </FormField>
              </div>
            )}
          </div>

          {clash && (
            <div className="mx-5 mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              <div className="flex items-start gap-2 font-medium"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {clash.what === 'status'
                  ? t('nb.clashBroken', { name: clash.name })
                  : clash.what === 'leave'
                    ? t('nb.clashLeave', { name: clash.name, from: format(new Date(clash.start!), 'd MMM h:mm a'), to: format(new Date(clash.end!), 'd MMM h:mm a') })
                    : t('nb.clash', { name: clash.name, token: String(clash.token ?? '—'), from: clash.start ? format(new Date(clash.start), 'h:mm a') : '—', to: clash.end ? format(new Date(clash.end), 'h:mm a') : '—' })}
              </div>
              {clash.nextFree ? (
                <Button size="sm" variant="outline" className="mt-2 border-red-200 bg-white" onClick={() => { const d = new Date(clash.nextFree!); setDate(format(d, 'yyyy-MM-dd')); setTime(format(d, 'HH:mm')) }}>
                  {t('nb.useNextFree', { time: format(new Date(clash.nextFree), 'd MMM h:mm a') })}
                </Button>
              ) : (
                <p className="mt-2">{t('nb.noFreeWeek')}</p>
              )}
            </div>
          )}
          {!clash && canCheck && clashQ.data === null && (
            <div className="mx-5 mb-4 flex items-center gap-2 text-sm text-green-700"><CheckCircle2 className="size-4" /> {t('nb.allFree')}</div>
          )}

          <div className="border-t p-5">
            <Button size="lg" className="w-full" onClick={submit} disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />}
              {lines.length > 1 ? t('nb.confirmMany', { n: String(lines.length) }) : t('nb.confirm')}
            </Button>
            <p className="mt-2 text-center text-xs text-muted-foreground">{t('nb.smsNote')}</p>
          </div>
        </Card>
      </div>

      <BookingDoneDialog messages={done} onNew={reset} />
      <AddFarmerDialog open={adding} onOpenChange={setAdding} defaultPhone={phone} onCreated={(f) => navigate(`/farmers/${f.id}?addField=1`)} />
    </div>
  )
}

function Step({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-baseline gap-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <div>{children}</div>
    </Card>
  )
}

function Choice({ on, onClick, icon: Icon, title, sub }: { on: boolean; onClick: () => void; icon: typeof CloudRain; title: string; sub: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn('flex items-start gap-3 rounded-lg border p-3 text-left transition-colors', on ? 'border-primary bg-accent' : 'hover:bg-muted/50')}>
      <Icon className={cn('mt-0.5 size-5 shrink-0', on ? 'text-primary' : 'text-muted-foreground')} />
      <span className="text-sm">
        <span className="block font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{sub}</span>
      </span>
    </button>
  )
}
