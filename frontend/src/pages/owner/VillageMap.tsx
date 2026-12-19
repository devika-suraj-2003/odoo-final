import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, MapPin, Route, Tractor, Users } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import type { Booking, Machine, MachineType, Village } from '@/types'

const TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']
const WAITING = ['REQUESTED', 'WAITING_RAIN']
/** The yard in Indore, where every machine starts its day. */
const YARD = { lat: 22.7196, lng: 75.8577 }
/** Villages this close (straight line) can share one machine run. */
const GROUP_KM = 8
const ROAD = 1.3 // roads are not straight
const KMH = 25
const HOURS_PER_DAY = 10

// Demo data has no coordinates, so known villages get rough ones.
const FALLBACK: Record<string, [number, number]> = {
  Sanwer: [22.97, 75.83], Depalpur: [22.85, 75.54], Hatod: [22.79, 75.74], Betma: [22.68, 75.62], Simrol: [22.54, 75.91],
  Sonkatch: [22.97, 76.35], Hatpipliya: [22.93, 76.27], 'Tonk Khurd': [23.02, 76.12],
}

type Point = { lat: number; lng: number }
function km(a: Point, b: Point) {
  const dx = (b.lng - a.lng) * 102.6 // km per degree of longitude near 22.8°N
  const dy = (b.lat - a.lat) * 111
  return Math.sqrt(dx * dx + dy * dy)
}

interface Spot extends Point { id: Village['id']; name: string; jobs: Booking[]; acres: number }
interface Trip { type: MachineType; stops: Spot[]; jobs: Booking[]; acres: number; hours: number; tripKm: number; savedKm: number }

const acresOf = (b: Booking) => (b.unit === 'ACRE' ? Number(b.estQty) : Number(b.fieldAcres ?? 0))
const hoursOf = (b: Booking) => (b.unit === 'HOUR' ? Number(b.estQty) : Number(b.estQty) * 0.75)

/** Nearest village next, starting from the yard. */
function order(spots: Spot[]) {
  const left = [...spots]
  const out: Spot[] = []
  let at: Point = YARD
  while (left.length) {
    left.sort((a, b) => km(at, a) - km(at, b))
    const next = left.shift()!
    out.push(next)
    at = next
  }
  return out
}

/** Busiest village first; every waiting farmer within GROUP_KM of it joins the same run. */
function planTrips(type: MachineType, spots: Spot[]): Trip[] {
  const left = spots.map((s) => ({ ...s, jobs: s.jobs.filter((j) => j.machineType === type) })).filter((s) => s.jobs.length)
  const trips: Trip[] = []
  while (left.length) {
    left.sort((a, b) => b.jobs.length - a.jobs.length || b.acres - a.acres)
    const seed = left[0]
    const near = left.filter((s) => km(seed, s) <= GROUP_KM)
    for (const s of near) left.splice(left.indexOf(s), 1)
    const jobs = near.flatMap((s) => s.jobs)
    if (jobs.length < 2) continue
    const stops = order(near)
    const tripKm = stops.reduce((sum, s, i) => sum + km(i ? stops[i - 1] : YARD, s), 0) * ROAD
    const aloneKm = jobs.reduce((sum, j) => sum + km(YARD, near.find((s) => s.jobs.includes(j))!), 0) * ROAD
    trips.push({
      type, stops, jobs, tripKm, savedKm: Math.max(0, aloneKm - tripKm),
      acres: jobs.reduce((s, j) => s + acresOf(j), 0), hours: jobs.reduce((s, j) => s + hoursOf(j), 0),
    })
  }
  return trips
}

export function VillageMap() {
  const { t } = useT()
  const q = useQuery({
    queryKey: ['village-map'],
    queryFn: async () => {
      const [villages, bookings, machines] = await Promise.all([api.villages.list(), api.bookings.list(), api.machines.list()])
      return { villages, bookings: bookings.items, machines }
    },
  })
  return (
    <div>
      <PageHeader title={t('nav.villageMap')} description={t('vmap.hint')} />
      <QueryState query={q}>{(d) => <MapView {...d} />}</QueryState>
    </div>
  )
}

function MapView({ villages, bookings, machines }: { villages: Village[]; bookings: Booking[]; machines: Machine[] }) {
  const { t } = useT()
  const [type, setType] = useState<MachineType | 'ALL'>('ALL')
  const [picked, setPicked] = useState<number | null>(null)

  const places = useMemo(() => villages.flatMap((v) => {
    const at = v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : FALLBACK[v.name] ? { lat: FALLBACK[v.name][0], lng: FALLBACK[v.name][1] } : null
    return at ? [{ id: v.id, name: v.name, ...at }] : []
  }), [villages])

  const waiting = bookings.filter((b) => WAITING.includes(b.status))
  const shown = waiting.filter((b) => type === 'ALL' || b.machineType === type)
  const spots: Spot[] = places.map((p) => {
    // Match by village id: two villages can share a name.
    const jobs = waiting.filter((b) => (b.villageId != null ? b.villageId === p.id : b.villageName === p.name))
    return { ...p, jobs, acres: jobs.reduce((s, j) => s + acresOf(j), 0) }
  })
  const visible = spots.map((s) => {
    const jobs = s.jobs.filter((j) => type === 'ALL' || j.machineType === type)
    return { ...s, jobs, acres: jobs.reduce((sum, j) => sum + acresOf(j), 0) }
  })
  const trips = (type === 'ALL' ? TYPES : [type]).flatMap((ty) => planTrips(ty, spots)).sort((a, b) => b.savedKm - a.savedKm)
  const trip = picked !== null ? trips[picked] : null

  const free = (ty: MachineType) => machines.filter((m) => m.type === ty && m.status === 'AVAILABLE').length
  const hot = [...visible].filter((s) => s.jobs.length).sort((a, b) => b.jobs.length - a.jobs.length)
  const maxJobs = Math.max(1, ...visible.map((s) => s.jobs.length))
  const savedKm = trips.reduce((s, tr) => s + tr.savedKm, 0)

  // Fit every village and the yard into the drawing.
  const all = [...places, YARD]
  const minLat = Math.min(...all.map((p) => p.lat)), maxLat = Math.max(...all.map((p) => p.lat))
  const minLng = Math.min(...all.map((p) => p.lng)), maxLng = Math.max(...all.map((p) => p.lng))
  const W = 720, H = 620, PAD = 36
  const scale = Math.min((W - 2 * PAD) / ((maxLng - minLng) * 102.6 || 1), (H - 2 * PAD) / ((maxLat - minLat) * 111 || 1))
  const xy = (p: Point) => ({ x: PAD + (p.lng - minLng) * 102.6 * scale, y: H - PAD - (p.lat - minLat) * 111 * scale })
  const yard = xy(YARD)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t('vmap.waiting')} value={shown.length} icon={Users} tone="amber" hint={t('vmap.waitingHint', { n: String(hot.length) })} />
        <StatCard label={t('vmap.trips')} value={trips.length} icon={Route} tone="green" hint={t('vmap.tripsHint', { km: String(Math.round(savedKm)) })} />
        <StatCard label={t('vmap.free')} value={(type === 'ALL' ? TYPES : [type]).reduce((s, ty) => s + free(ty), 0)} icon={Tractor} tone="sky" hint={t('vmap.freeHint')} />
      </div>

      <div className="flex flex-wrap gap-2">
        {(['ALL', ...TYPES] as const).map((ty) => (
          <Button key={ty} size="sm" variant={type === ty ? 'default' : 'outline'} onClick={() => { setType(ty); setPicked(null) }}>
            {ty !== 'ALL' && <MachineIcon type={ty} className="size-5" />}
            {ty === 'ALL' ? t('vmap.allMachines') : t(`machine.${ty}`)}
            {ty !== 'ALL' && <span className="text-xs opacity-70">· {t('vmap.freeShort', { n: String(free(ty)) })}</span>}
          </Button>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <Card className="gap-3 p-4">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded-lg bg-green-50/60" role="img" aria-label={t('vmap.mapLabel')}>
            {trip && (
              <polyline fill="none" stroke="currentColor" strokeWidth={3} strokeDasharray="6 5" className="text-primary"
                points={[yard, ...trip.stops.map(xy)].map((p) => `${p.x},${p.y}`).join(' ')} />
            )}
            {visible.map((s) => {
              const { x, y } = xy(s)
              const share = s.jobs.length / maxJobs
              const onTrip = trip?.stops.some((st) => st.id === s.id)
              return (
                <g key={s.id}>
                  {s.jobs.length > 0 && <circle cx={x} cy={y} r={10 + share * 18} className={cn(share > 0.66 ? 'fill-red-500/35' : share > 0.33 ? 'fill-orange-400/35' : 'fill-amber-300/45')} />}
                  <circle cx={x} cy={y} r={s.jobs.length ? 5 : 3} className={cn(onTrip ? 'fill-primary' : s.jobs.length ? 'fill-red-700' : 'fill-muted-foreground/40')} />
                  {(s.jobs.length > 0 || onTrip) && (
                    <text x={x > W - 140 ? x - 9 : x + 9} y={y - 8} textAnchor={x > W - 140 ? 'end' : 'start'} className="fill-foreground text-[13px] font-medium" paintOrder="stroke" stroke="white" strokeWidth={3}>{s.name} · {s.jobs.length}</text>
                  )}
                </g>
              )
            })}
            <g>
              <rect x={yard.x - 8} y={yard.y - 8} width={16} height={16} rx={3} className="fill-primary" />
              <text x={yard.x - 12} y={yard.y + 4} textAnchor="end" className="fill-primary text-[13px] font-semibold">{t('vmap.yard')}</text>
            </g>
          </svg>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="size-3 rounded-full bg-red-500/50" /> {t('vmap.legendHot')}</span>
            <span className="flex items-center gap-1"><span className="size-3 rounded-full bg-amber-300/70" /> {t('vmap.legendSome')}</span>
            <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-primary" /> {t('vmap.legendYard')}</span>
          </div>
        </Card>

        <Card className="gap-3 p-4">
          <div className="flex items-center gap-2 font-semibold"><Route className="size-5 text-primary" /> {t('vmap.groupTitle')}</div>
          <p className="text-sm text-muted-foreground">{t('vmap.groupHint', { km: String(GROUP_KM) })}</p>
          {trips.length === 0 && <p className="rounded-lg bg-muted/60 p-3 text-sm">{t('vmap.noTrips')}</p>}
          <div className="space-y-3">
            {trips.map((tr, i) => (
              <button key={`${tr.type}-${tr.stops[0].name}`} type="button" onClick={() => setPicked(picked === i ? null : i)}
                className={cn('w-full rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/50', picked === i && 'border-primary bg-primary/5 ring-1 ring-primary')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium"><MachineIcon type={tr.type} className="size-5" /> {t(`machine.${tr.type}`)}</span>
                  <span className="text-green-700">−{Math.round(tr.savedKm)} km</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className="text-muted-foreground">{t('vmap.yard')}</span>
                  {tr.stops.map((s) => (
                    <span key={s.id} className="flex items-center gap-1"><ArrowRight className="size-3 text-muted-foreground" />{s.name} ({s.jobs.filter((j) => j.machineType === tr.type).length})</span>
                  ))}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t('vmap.tripLine', {
                    farmers: String(tr.jobs.length), acres: String(Math.round(tr.acres * 10) / 10), hours: String(Math.round(tr.hours)),
                    days: String(Math.max(1, Math.ceil(tr.hours / HOURS_PER_DAY))), km: String(Math.round(tr.tripKm)), min: String(Math.round(((tr.savedKm) / KMH) * 60)),
                  })}
                </div>
                {picked === i && (
                  <div className="mt-2 space-y-1 border-t pt-2 text-xs">
                    {tr.jobs.map((j) => <div key={j.id} className="flex justify-between"><span>#{j.token} {j.farmerName} · {j.villageName}</span><span>{Number(j.estQty)} {j.unit === 'HOUR' ? 'h' : t('vmap.acres')}</span></div>)}
                  </div>
                )}
              </button>
            ))}
          </div>
          {trips.length > 0 && <Button asChild variant="outline" size="sm"><Link to="/queue/manage">{t('vmap.openQueue')}</Link></Button>}
        </Card>
      </div>

      {hot.length > 0 && (
        <Card className="gap-2 p-4">
          <div className="flex items-center gap-2 font-semibold"><MapPin className="size-5 text-red-600" /> {t('vmap.hotTitle')}</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {hot.slice(0, 8).map((s) => (
              <div key={s.id} className="rounded-lg bg-muted/50 p-3 text-sm">
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-muted-foreground">{t('vmap.hotLine', { n: String(s.jobs.length), acres: String(Math.round(s.acres * 10) / 10), km: String(Math.round(km(YARD, s) * ROAD)) })}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
