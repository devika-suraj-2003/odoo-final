import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { addDays, format, parseISO } from 'date-fns'
import { CalendarDays, CheckCircle2, Clock, CloudRain, Loader2, MessageSquareText, Tractor, User } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, type Quote } from '@/api/farmerApi'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { cn } from '@/lib/utils'
import { isHourly, type Booking, type MachineType } from '@/types'

const TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'TRACTOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card className="gap-4 p-5">
      <h2 className="flex items-center gap-3 font-semibold">
        <span className="grid size-7 place-items-center rounded-full bg-green-100 text-sm text-green-800">{n}</span>{title}
      </h2>
      {children}
    </Card>
  )
}

export function KisanBook() {
  const { t } = useT()
  const qc = useQueryClient()
  const me = useQuery({ queryKey: ['kisan-me'], queryFn: farmerApi.me })
  const [type, setType] = useState<MachineType | null>(null)
  const [fieldId, setFieldId] = useState<string | null>(null)
  const [date, setDate] = useState(format(addDays(new Date(), 1), 'yyyy-MM-dd'))
  const [time, setTime] = useState('')
  const [hours, setHours] = useState(4)
  const hourly = type ? isHourly(type) : false
  const [done, setDone] = useState<Booking | null>(null)

  const fields = me.data?.fields ?? []
  const field = fieldId ?? (fields.length === 1 ? fields[0].id : null)
  // Only free start times are offered: a time that is booked never shows up.
  const slots = useQuery({
    queryKey: ['kisan-slots', type, field, date, hourly ? hours : null],
    queryFn: () => farmerApi.slots(type!, field!, date, hourly ? hours : undefined),
    enabled: Boolean(type && field && date),
  })
  const freeTimes = (slots.data ?? []).map((s) => format(parseISO(s.start), 'HH:mm'))
  const pickedTime = freeTimes.includes(time) ? time : ''
  const quote = useQuery({
    queryKey: ['kisan-quote', type, field, date, pickedTime, hourly ? hours : null],
    queryFn: () => farmerApi.quote(type!, field!, date, pickedTime || undefined, hourly ? hours : undefined),
    enabled: Boolean(type && field && date && (pickedTime || (slots.isSuccess && !slots.data.length))),
  })
  const book = useMutation({
    mutationFn: (q: Quote) => farmerApi.book(q.machineType, q.fieldId, q.waitsForRain ? null : q.slot!.start, hourly ? hours : undefined),
    onSuccess: (rows) => {
      setDone(rows[0])
      qc.invalidateQueries({ queryKey: ['kisan-bookings'] })
    },
  })

  if (done) {
    return (
      <Card className="mx-auto max-w-lg gap-4 p-8 text-center">
        <CheckCircle2 className="mx-auto size-16 text-green-600" />
        <h1 className="text-2xl font-semibold">{t('kisan.booked')}</h1>
        <div className="text-5xl font-bold tabular-nums text-primary">#{done.token}</div>
        <p className="text-muted-foreground">
          {t(`machine.${done.machineType}`)} · {done.start ? format(parseISO(done.start), 'EEEE d MMM, h:mm a') : t('kisan.rainWait')}
        </p>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><MessageSquareText className="size-4" /> {t('kisan.smsSent')}</p>
        <div className="flex justify-center gap-2 pt-2">
          <Button asChild><Link to="/kisan/bookings">{t('kisan.seeBookings')}</Link></Button>
          <Button variant="outline" onClick={() => { setDone(null); setType(null); book.reset() }}>{t('kisan.bookAnother')}</Button>
        </div>
      </Card>
    )
  }

  const q = quote.data
  const chosenField = fields.find((f) => f.id === field)
  return (
    <div className="space-y-6">
      <PageHeader title={t('kisan.bookTitle')} description={t('kisan.bookSub')} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Step n={1} title={t('kisan.whichMachine')}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {TYPES.map((ty) => (
                <button key={ty} type="button" onClick={() => setType(ty)}
                  className={cn('flex flex-col items-center gap-2 rounded-xl border bg-card p-4 text-sm font-medium transition-colors', type === ty ? 'border-primary bg-primary/5 ring-2 ring-primary' : 'hover:bg-muted/50')}>
                  <MachineIcon type={ty} className="size-11" />
                  {t(`machine.${ty}`)}
                </button>
              ))}
            </div>
          </Step>

          <Step n={2} title={t('kisan.whichField')}>
            {fields.length === 0 && me.data && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t('kisan.noFields')}</p>}
            <div className="grid gap-3 md:grid-cols-2">
              {fields.map((f) => (
                <button key={f.id} type="button" onClick={() => setFieldId(f.id)}
                  className={cn('rounded-xl border bg-card p-4 text-left text-sm', field === f.id ? 'border-primary bg-primary/5 ring-2 ring-primary' : 'hover:bg-muted/50')}>
                  <div className="font-medium">{f.name}</div>
                  <div className="text-muted-foreground">{f.villageName} · {f.acres} {t('kisan.acres')} · {f.crop === 'OTHER' && f.cropName ? f.cropName : t(`crop.${f.crop}`)}</div>
                </button>
              ))}
            </div>
          </Step>

          <Step n={3} title={t('kisan.whichDayTime')}>
            <div className="max-w-xs">
              <Label htmlFor="kb-date" className="mb-1.5 block">{t('kisan.day')}</Label>
              <Input id="kb-date" type="date" className="h-11" min={format(new Date(), 'yyyy-MM-dd')} value={date} onChange={(e) => { setDate(e.target.value); setTime('') }} />
            </div>
            <div className="mt-4">
              <Label className="mb-1.5 block">{t('kisan.freeTimes')}</Label>
              {!(type && field) ? (
                <p className="text-sm text-muted-foreground">{t('kisan.pickFirst')}</p>
              ) : slots.isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {t('kisan.checking')}</div>
              ) : freeTimes.length ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('kisan.freeTimes')}>
                  {(slots.data ?? []).map((s) => {
                    const hm = format(parseISO(s.start), 'HH:mm')
                    return (
                      <button key={s.start} type="button" aria-pressed={pickedTime === hm} onClick={() => setTime(hm)}
                        className={cn('h-10 min-w-20 rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors', pickedTime === hm ? 'border-primary bg-primary text-primary-foreground' : 'border-green-600/30 bg-green-50 text-green-900 hover:bg-green-100')}>
                        {format(parseISO(s.start), 'h:mm a')}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-sm text-amber-800">
                  {t('kisan.noFreeTimes')}
                  <Button type="button" size="sm" variant="outline" onClick={() => { setDate(format(addDays(parseISO(date), 1), 'yyyy-MM-dd')); setTime('') }}>{t('kisan.nextDay')}</Button>
                </div>
              )}
              {freeTimes.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{t('kisan.onlyFree', { n: String(freeTimes.length) })}</p>}
            </div>
            {hourly && (
              <div className="mt-4">
                <Label className="mb-1.5 block">{t('kisan.howLong')}</Label>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('kisan.howLong')}>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((h) => (
                    <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h)}
                      className={cn('h-10 min-w-12 rounded-lg border px-3 text-sm font-medium transition-colors', hours === h ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted/50')}>
                      {t('kisan.hoursN', { n: String(h) })}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Step>
        </div>

        <Card className="gap-4 p-5 lg:sticky lg:top-24">
          <h2 className="font-semibold">{t('kisan.summary')}</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('kisan.machine')}</dt><dd className="font-medium">{type ? t(`machine.${type}`) : '-'}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('kisan.field')}</dt><dd className="font-medium">{chosenField ? `${chosenField.name} · ${chosenField.acres} ${t('kisan.acres')}` : '-'}</dd></div>
          </dl>
          {!(type && field) && <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{t('kisan.pickFirst')}</p>}
          {type && field && !quote.isFetching && !q && freeTimes.length > 0 && <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{t('kisan.pickTime')}</p>}
          {type && field && quote.isLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {t('kisan.checking')}</div>}
          {quote.error && <p className="text-sm text-destructive">{toApiError(quote.error).error}</p>}
          {q && type && field && (
            <>
              <div className="border-t pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">{t('kisan.price')}</span>
                  <span className="text-3xl font-semibold">{formatRupees(q.total)}</span>
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {formatRupees(q.rate)} / {q.unit === 'HOUR' ? t('kisan.hour') : t('kisan.acre')} × {q.estQty}
                </div>
              </div>
              <div className="border-t pt-4">
                {q.waitsForRain ? (
                  <p className="flex gap-2 text-sm"><CloudRain className="size-5 shrink-0 text-sky-600" /> {t('kisan.rainExplain')}</p>
                ) : q.slot ? (
                  <div className="space-y-1.5 text-sm">
                    <div className="flex items-center gap-2 text-base font-semibold"><CalendarDays className="size-5 text-primary" /> {format(parseISO(q.slot.start), 'EEEE d MMM')}</div>
                    <div className="flex items-center gap-2 font-medium"><Clock className="size-4 text-primary" /> {t('kisan.fromTo', { from: format(parseISO(q.slot.start), 'h:mm a'), to: format(parseISO(q.slot.end), 'h:mm a'), n: String(Math.round(((parseISO(q.slot.end).getTime() - parseISO(q.slot.start).getTime()) / 3_600_000) * 10) / 10) })}</div>
                    {q.slot.machine && <div className="flex items-center gap-2 text-muted-foreground"><Tractor className="size-4" /> {q.slot.machine.name}{q.slot.tractor ? ` + ${q.slot.tractor.name}` : ''}</div>}
                    {q.slot.operator && <div className="flex items-center gap-2 text-muted-foreground"><User className="size-4" /> {t('kisan.operator', { name: q.slot.operator.name })}</div>}
                    {format(parseISO(q.slot.start), 'yyyy-MM-dd') !== date && <p className="text-xs text-amber-700">{t('kisan.dayFull')}</p>}
                  </div>
                ) : (
                  <p className="text-sm text-amber-800">{q.noSlot ?? t('kisan.nothingFree')}</p>
                )}
              </div>
              {book.error && <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{toApiError(book.error).error}</p>}
              <Button className="h-12 text-base" disabled={book.isPending || (!q.slot && !q.waitsForRain)} onClick={() => book.mutate(q)}>
                {book.isPending && <Loader2 className="animate-spin" />} {t('kisan.confirm')}
              </Button>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
