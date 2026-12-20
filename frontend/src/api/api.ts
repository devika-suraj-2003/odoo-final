// Every screen talks to the backend through this file only.
// VITE_USE_MOCK=true -> mock data; false -> Athul's API at VITE_API_URL.
import axios, { AxiosError } from 'axios'
import type { Id, BreakdownReport, DieselFill as DieselFillRow, ServiceRecord, ReturnResult, SmallTool, ToolRental, FarmerBill, KhataRow, LedgerEntry, PayMethod, Part, PayWeek, ApiError, Role, Booking, District, Farmer, FarmerDetail, FarmerGroup, Field, Machine, Paged, RainTotal, Request, RequestSource, TodaySummary, User, Village } from '@/types'
import * as mock from './mock/data'
import * as A from './adapters'
import { addToOutbox, cacheJobs, cachedJobs, isOffline, updateCachedJob, type OutboxItem } from '@/lib/outbox'
import { settleTool, TOOL_DEPOSIT, bookingMessage, NEEDS_TRACTOR, TRAVEL_MINUTES, workHours } from '@/lib/booking'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'
/**
 * Parts of the real API that are ready, while the rest stays on demo data.
 * VITE_LIVE=auth,farmers,bookings,jobs,money,fleet -> those parts come from the backend, everything else is mock.
 * money = khata, bills, tools, passbook, owner screens, payroll, messages, settings. fleet = parts, breakdowns, service, diesel.
 * VITE_USE_MOCK=false     -> everything is live.
 */
const LIVE = new Set((import.meta.env.VITE_LIVE ?? '').split(',').map((s: string) => s.trim()).filter(Boolean))
export type LivePart = 'auth' | 'farmers' | 'bookings' | 'jobs' | 'money' | 'fleet'
export const live = (part: LivePart) => !USE_MOCK || LIVE.has(part)
export const SIGNUP_OPEN = !live('auth')
const MOCK_ID_KEY = 'dharti.mockId'
/** The signed-in user's id in the demo data. With live login, the demo user with the same phone. */
export function mockMeId(): Id | undefined {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token?.startsWith('mock-')) return toIdLocal(token.slice(5))
  return toIdLocal(localStorage.getItem(MOCK_ID_KEY) ?? undefined)
}
const toIdLocal = (v?: string) => (v === undefined || v === '' ? undefined : /^\d+$/.test(v) ? Number(v) : v)
const API_URL = import.meta.env.VITE_API_URL || '/api'
export const TOKEN_KEY = 'dharti.token'

const http = axios.create({ baseURL: API_URL })
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

/** Turns any failure into { error, details } so screens show one kind of message. */
export function toApiError(err: unknown): ApiError & { status?: number } {
  if (err instanceof AxiosError) {
    const data = err.response?.data as ApiError | undefined
    return { error: data?.error ?? err.message, details: data?.details, status: err.response?.status }
  }
  if (err && typeof err === 'object' && 'error' in err) return err as ApiError
  return { error: String(err) }
}

/** Athul's Booking (and OpJob) in the shape the screens use. API.md "Response fields". */
type ApiJob = { startMeter?: number; startMeterPhoto?: string | null; startedAt?: string | null; endMeter?: number | null; endedAt?: string | null; acresDone?: number | null; photoUrl?: string | null; confirmMethod?: 'OTP' | 'ON_SCREEN' | null; stuckMinutes?: number; stuckReason?: string | null; stuckStartedAt?: string | null }
type ApiBooking = Booking & { tractorName?: string | null; job?: ApiJob | null }
export function fromApiBooking(raw: ApiBooking): Booking {
  const { job, tractorName, ...b } = raw
  return {
    ...b,
    machineName: b.machineName ? (tractorName ? `${b.machineName} + ${tractorName}` : b.machineName) : '—',
    operatorName: b.operatorName ?? '—',
    startedAt: job?.startedAt ?? null,
    finishedAt: job?.endedAt ?? null,
    startPhoto: job?.startMeterPhoto ?? null,
    endPhoto: job?.photoUrl ?? null,
    actualQty: job?.acresDone ?? null,
    confirmedBy: job?.confirmMethod ?? null,
    meterStart: job?.startMeter ?? null,
    meterEnd: job?.endMeter ?? null,
    stuck: job?.stuckMinutes ? [{ minutes: job.stuckMinutes, reason: job.stuckReason ?? '', at: job.startedAt ?? '' }] : [],
  }
}
/** Our booking form in the body POST /bookings and /bookings/check expect. */
function toApiBookingBody(input: NewBooking) {
  const { lines, unit: _unit, rate, priceOverrideReason, ...rest } = input
  return {
    ...rest,
    lines: lines.map((l) => ({ farmerId: l.farmerId, fieldId: l.fieldId, estQty: l.qty })),
    // The server works out the standard or group rate; send ours only when the manager changed it.
    ...(priceOverrideReason ? { rate, priceOverrideReason } : {}),
  }
}

export const wait = <T,>(value: T, ms = 350) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), ms))
export const get = <T,>(url: string, params?: object) => http.get<T>(url, { params }).then((r) => r.data)
export const post = <T,>(url: string, body?: unknown) => http.post<T>(url, body).then((r) => r.data)
export const patch = <T,>(url: string, body?: unknown) => http.patch<T>(url, body).then((r) => r.data)

function search<T extends { name?: string; phone?: string }>(items: T[], q?: string) {
  if (!q) return items
  const s = q.toLowerCase()
  return items.filter((i) => i.name?.toLowerCase().includes(s) || i.phone?.includes(s))
}

export interface RegisterInput {
  name: string
  phone: string
  role: Role
  password: string
}

// Mock sign-ups are kept in localStorage so they survive a refresh.
const MOCK_USERS_KEY = 'dharti.mockUsers'
const mockUsers = (): (User & { password: string })[] => [
  ...mock.users.map((u) => ({ ...u, password: 'demo123' })),
  ...JSON.parse(localStorage.getItem(MOCK_USERS_KEY) ?? '[]'),
]

export interface NewFarmer {
  name: string
  phone: string
  villageId: Id
  groupId?: Id | null
  language: 'hi' | 'en'
}

export interface NewField {
  farmerId: Id
  name: string
  villageId: Id
  districtId: Id
  enteredValue: number
  enteredUnit: 'BIGHA' | 'ACRE'
  crop: Field['crop']
}

export interface NewBookingLine {
  farmerId: Id
  fieldId: Id
  qty: number
}
export interface NewBooking {
  lines: NewBookingLine[]
  machineType: Booking['machineType']
  machineId?: Id | null
  tractorId?: Id | null
  operatorId?: Id | null
  /** first job start; later lines follow one after another. null = waiting for rain */
  start: string | null
  rate: number
  unit: Booking['unit']
  priceOverrideReason?: string | null
  groupId?: Id | null
  /** the request this booking answers; the backend marks it BOOKED */
  requestId?: Id | null
}
export interface Clash {
  token: number | null
  /** leave = operator on leave, status = machine BROKEN or in SERVICE */
  what: 'machine' | 'tractor' | 'operator' | 'leave' | 'status'
  name: string
  start: string | null
  end: string | null
  /** earliest start where the whole job fits; null = nothing free in 7 days */
  nextFree: string | null
}
export interface FreeSlot {
  start: string
  end: string
  machine: { id: Id; name: string } | null
  tractor: { id: Id; name: string } | null
  operator: { id: Id; name: string } | null
}
export interface BookingMessage {
  farmerName: string
  phone: string
  token: number
  text: string
}

export interface QueueEntry { token: number; machineType: Booking['machineType']; villageName?: string; start?: string | null }
export interface QueueBoard { working: QueueEntry[]; next: QueueEntry[]; waiting: number }
type ApiQueueEntry = Omit<QueueEntry, 'machineType'> & { reason?: 'RAIN' | 'SLOT' }
interface ApiQueue { queues: { machineType: Booking['machineType']; nowServing: ApiQueueEntry[]; next: ApiQueueEntry[]; waiting: ApiQueueEntry[] }[] }

const ACTIVE = ['CONFIRMED', 'IN_PROGRESS', 'REQUESTED']
const addMin = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60_000).toISOString()

/** Start/end for each line, back to back with travel time in between. */
function plan(input: NewBooking) {
  let cursor = input.start!
  return input.lines.map((l) => {
    const start = cursor
    const end = addMin(start, Math.round(workHours(input.machineType, input.unit, l.qty) * 60))
    cursor = addMin(end, TRAVEL_MINUTES)
    return { ...l, start, end }
  })
}

function findClash(input: NewBooking): Omit<Clash, 'nextFree'> | null {
  if (!input.start) return null
  for (const slot of plan(input)) {
    for (const b of mock.bookings) {
      if (!ACTIVE.includes(b.status) || !b.start || !b.end) continue
      // the travel gap counts as busy time too
      if (!(slot.start < addMin(b.end, TRAVEL_MINUTES) && addMin(slot.end, TRAVEL_MINUTES) > b.start)) continue
      const used = [b.machineId, b.tractorId].filter(Boolean)
      const hit: Clash['what'] | null =
        input.machineId && used.includes(input.machineId) ? 'machine'
        : input.tractorId && used.includes(input.tractorId) ? 'tractor'
        : input.operatorId && b.operatorId === input.operatorId ? 'operator' : null
      if (hit) {
        const id = hit === 'operator' ? input.operatorId : hit === 'tractor' ? input.tractorId : input.machineId
        const name = hit === 'operator' ? mock.operators.find((o) => o.id === id)?.name : mock.machines.find((m) => m.id === id)?.name
        return { token: b.token, what: hit, name: name ?? '', start: b.start, end: b.end }
      }
    }
  }
  return null
}

function checkClash(input: NewBooking): Clash | null {
  const first = findClash(input)
  if (!first) return null
  let tryInput = { ...input, start: addMin(first.end!, TRAVEL_MINUTES) }
  for (let i = 0; i < 30; i++) {
    const c = findClash(tryInput)
    if (!c) break
    tryInput = { ...tryInput, start: addMin(c.end!, TRAVEL_MINUTES) }
  }
  return { ...first, nextFree: tryInput.start! }
}

function khataRow(f: Farmer): KhataRow {
  const lines = mock.ledger.filter((e) => e.farmerId === f.id)
  const balance = lines.reduce((s, e) => s + e.amount, 0)
  // oldest debit not yet covered by payments (first in, first out)
  let paid = -lines.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0)
  let oldest: string | null = null
  for (const d of lines.filter((e) => e.amount > 0).sort((a, b) => a.date.localeCompare(b.date))) {
    if (paid >= d.amount) { paid -= d.amount; continue }
    oldest = d.date
    break
  }
  return {
    ...f, balance, villageName: mock.villages.find((v) => v.id === f.villageId)?.name,
    oldestUnpaidDays: oldest && balance > 0 ? Math.floor((Date.now() - new Date(oldest).getTime()) / 86_400_000) : 0,
    lastReminderAt: mock.reminders[f.id] ?? null,
  }
}

function billFor(farmerId: Id): FarmerBill {
  const row = khataRow(mock.farmers.find((f) => f.id === farmerId)!)
  let running = 0
  const entries = mock.ledger.filter((e) => e.farmerId === farmerId).sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ ...e, running: (running += e.amount) }))
  return { farmer: row, entries, balance: row.balance, billToken: `b${farmerId}`, upiId: mock.UPI_ID }
}

function joinBreakdown(b: BreakdownReport): BreakdownReport {
  return { ...b, machineName: mock.machines.find((m) => m.id === b.machineId)?.name, partName: mock.parts.find((p) => p.id === b.partId)?.name }
}

function joinJob(b: Booking): Booking {
  const farmer = mock.farmers.find((f) => f.id === b.farmerId)
  const field = mock.fields.find((f) => f.id === b.fieldId)
  return { ...b, farmerPhone: farmer?.phone, fieldName: field?.name, fieldAcres: field?.acres }
}

/** What the operator enters at the end of a job. */
export interface JobEnd { photo: string; endMeter: number; acresDone: number }
/** The bill the server works out: a preview after /end, the real one after /confirm. */
export interface JobBill { booking: Booking; amount: number; billQty?: number; warning?: string | null }
type ApiBill = Omit<JobBill, 'booking'> & { booking: ApiBooking }
const billFromApi = (r: ApiBill): JobBill => ({ ...r, booking: fromApiBooking(r.booking) })
/** Demo only: what the farmer would be billed. HOUR jobs use the meter, ACRE jobs the acres. */
const mockQty = (b: Booking, e: JobEnd) => (b.unit === 'HOUR' && b.meterStart != null ? Math.max(0, e.endMeter - b.meterStart) : e.acresDone)
export const MOCK_OTP = '1234'

/** Operator actions that always talk to the server. api.op wraps these with offline mode. */
const opDirect = {
  jobs: (): Promise<Booking[]> => {
    if (live('jobs')) return get<ApiBooking[]>('/op/jobs').then((r) => r.map(fromApiBooking))
    const me = mockMeId()
    return wait(mock.bookings.filter((b) => b.operatorId === me && b.start && b.status !== 'CANCELLED').sort((a, b) => a.start!.localeCompare(b.start!)).map(joinJob))
  },
  job: (id: Id): Promise<Booking> => {
    if (live('jobs')) return get<ApiBooking>(`/op/jobs/${id}`).then(fromApiBooking)
    const b = mock.bookings.find((x) => x.id === id)
    return b ? wait(joinJob(b)) : Promise.reject({ error: 'Job not found' })
  },
  start: (id: Id, photo: string, meter: number, at?: string): Promise<Booking> => {
    if (live('jobs')) return post<ApiBooking>(`/op/jobs/${id}/start`, { startMeter: meter, startMeterPhoto: photo, at }).then(fromApiBooking)
    const b = mock.bookings.find((x) => x.id === id)!
    Object.assign(b, { status: 'IN_PROGRESS', startedAt: at ?? new Date().toISOString(), startPhoto: photo, meterStart: meter })
    return wait(joinJob(b))
  },
  /** The phone asks "how long were you stuck"; the API keeps a start and stop time, so we send both. */
  stuck: async (id: Id, minutes: number, reason: string, at?: string): Promise<Booking> => {
    if (live('jobs')) {
      const stop = at ? new Date(at) : new Date()
      const begin = new Date(stop.getTime() - minutes * 60_000)
      await post(`/op/jobs/${id}/stuck/start`, { at: begin.toISOString() })
      return post<ApiBooking>(`/op/jobs/${id}/stuck/stop`, { stuckReason: reason, at: stop.toISOString() }).then(fromApiBooking)
    }
    const b = mock.bookings.find((x) => x.id === id)!
    b.stuck = [...(b.stuck ?? []), { minutes, reason, at: at ?? new Date().toISOString() }]
    return wait(joinJob(b))
  },
  /** Saves the end readings. On the real API this also texts the farmer a 4-digit code. */
  end: (id: Id, input: JobEnd, at?: string): Promise<JobBill> => {
    if (live('jobs')) return post<ApiBill>(`/op/jobs/${id}/end`, { endMeter: input.endMeter, acresDone: input.acresDone, photoUrl: input.photo, at }).then(billFromApi)
    const b = mock.bookings.find((x) => x.id === id)!
    Object.assign(b, { finishedAt: at ?? new Date().toISOString(), endPhoto: input.photo, meterEnd: input.endMeter, actualQty: input.acresDone })
    return wait({ booking: joinJob(b), amount: Math.round(mockQty(b, input) * b.rate) })
  },
  /** The farmer agrees: with the texted code, or by name on the operator's phone when there's no signal. */
  confirm: (id: Id, by: { method: 'OTP'; otp: string } | { method: 'ON_SCREEN'; name: string }, at?: string): Promise<JobBill> => {
    if (live('jobs'))
      return post<ApiBill>(`/op/jobs/${id}/confirm`, by.method === 'OTP' ? { confirmMethod: 'OTP', otp: by.otp, at } : { confirmMethod: 'ON_SCREEN', confirmedByName: by.name, at }).then(billFromApi)
    if (by.method === 'OTP' && by.otp !== MOCK_OTP) return Promise.reject({ error: 'Wrong code. Ask the farmer to read it again.', details: { otp: 'wrong' }, status: 400 })
    const b = mock.bookings.find((x) => x.id === id)!
    const qty = b.unit === 'HOUR' && b.meterStart != null && b.meterEnd != null ? Math.max(0, b.meterEnd - b.meterStart) : b.actualQty ?? b.estQty
    const amount = Math.round(qty * b.rate)
    if (b.status === 'DONE') return wait({ booking: joinJob(b), amount })
    Object.assign(b, { status: 'DONE', confirmedBy: by.method })
    mock.ledger.push({ id: Date.now(), farmerId: b.farmerId, date: b.finishedAt ?? new Date().toISOString(), kind: 'CHARGE', text: `${b.machineName}, ${qty} ${b.unit === 'HOUR' ? 'hours' : 'acres'}`, amount, bookingToken: b.token, photos: [b.startPhoto, b.endPhoto].filter(Boolean) as string[] })
    return wait({ booking: joinJob(b), amount })
  },
  diesel: (input: { machineId: Id; litres: number; amount: number; engineHours: number; photo: string }, at?: string): Promise<{ expectedLitres: number; flagged: boolean }> => {
    if (live('jobs') || live('fleet')) { const { photo, ...rest } = input; return post('/op/diesel', { ...rest, photoUrl: photo, at }) }
    const m = mock.machines.find((x) => x.id === input.machineId)
    const hoursSinceFill = 6
    const expectedLitres = Math.round(hoursSinceFill * (m?.expectedLitresPerHour ?? 4.5))
    const flagged = input.litres > expectedLitres * 1.2
    const me = mock.users.find((u) => u.id === mockMeId())
    mock.dieselFills.unshift({ id: Date.now(), machineId: input.machineId, operatorName: me?.name ?? 'Operator', at: at ?? new Date().toISOString(), litres: input.litres, amount: input.amount, hoursWorked: hoursSinceFill, expectedLitres, flagged })
    return wait({ expectedLitres, flagged })
  },
}

export const api = {
  auth: {
    // Staff accounts are fixed. Only farmers can sign up, in the farmer app
    register: (_input: RegisterInput): Promise<{ token: string; user: User }> =>
      Promise.reject({ error: 'Staff accounts cannot be created here. Farmers can sign up on the farmer login.' }),
    login: (phone: string, password: string): Promise<{ token: string; user: User }> => {
      if (live('auth'))
        return post<{ token: string; user: User }>('/auth/login', { phone, password }).then((r) => {
          // Keep demo screens working for this person while only part of the API is live
          const demo = mock.users.find((u) => u.phone === r.user.phone)
          if (demo) localStorage.setItem(MOCK_ID_KEY, String(demo.id))
          return r
        })
      const found = mockUsers().find((u) => u.phone === phone && u.password === password)
      if (!found) return Promise.reject({ error: 'Wrong phone number or password' })
      const { password: _pw, ...user } = found
      void _pw
      return wait({ token: `mock-${user.id}`, user })
    },
    me: (): Promise<User> => {
      if (live('auth')) return get('/auth/me')
      const id = mockMeId()
      const found = mockUsers().find((u) => u.id === id)
      const user = found && { id: found.id, name: found.name, phone: found.phone, role: found.role }
      return user ? wait(user, 50) : Promise.reject({ error: 'Not logged in' })
    },
  },

  dashboard: {
    today: (): Promise<TodaySummary> =>
      !live('money')
        ? wait({
            bookingsToday: mock.bookings.filter((b) => b.start).length,
            machinesOut: mock.machines.filter((m) => m.status === 'BUSY').length + 2,
            toolsOverdue: 4,
            unpaidThisWeek: 38400,
            jobs: mock.bookings,
            alerts: mock.alerts,
          })
        : get<TodaySummary & { jobs: ApiBooking[] }>('/dashboard/today').then((r) => ({ ...r, jobs: r.jobs.map(fromApiBooking) })),
  },

  farmers: {
    list: (params: { search?: string; villageId?: Id } = {}): Promise<Paged<Farmer>> => {
      if (live('farmers')) return get('/farmers', { limit: 5000, ...params })
      const items = search(mock.farmers, params.search)
        .filter((f) => !params.villageId || f.villageId === params.villageId)
        .map((f) => ({ ...f, balance: khataRow(f).balance, villageName: mock.villages.find((v) => v.id === f.villageId)?.name }))
      return wait({ items, total: items.length })
    },
    get: (id: Id): Promise<FarmerDetail> => {
      if (live('farmers')) return get(`/farmers/${id}`)
      const f = mock.farmers.find((x) => x.id === id)
      if (!f) return Promise.reject({ error: 'Farmer not found' })
      return wait({
        ...f,
        balance: khataRow(f).balance,
        villageName: mock.villages.find((v) => v.id === f.villageId)?.name,
        fields: mock.fields.filter((x) => x.farmerId === id),
        bookings: mock.bookings.filter((b) => b.farmerId === id),
        group: mock.groups.find((g) => g.id === f.groupId) ?? null,
      })
    },
    create: (input: NewFarmer): Promise<Farmer> => {
      if (live('farmers')) return post('/farmers', input)
      if (mock.farmers.some((f) => f.phone === input.phone)) return Promise.reject({ error: 'A farmer with this phone number already exists', details: { phone: 'duplicate' } })
      const farmer: Farmer = { id: Date.now(), reliabilityScore: 60, balance: 0, ...input }
      mock.farmers.unshift(farmer)
      if (input.groupId) mock.groups.find((g) => g.id === input.groupId)?.memberIds.push(farmer.id)
      return wait(farmer)
    },
    byPhone: (phone: string): Promise<Farmer | null> =>
      !live('farmers') ? wait(mock.farmers.find((f) => f.phone === phone) ?? null, 150) : get(`/farmers/by-phone/${phone}`),
  },

  fields: {
    create: (input: NewField): Promise<Field> => {
      if (live('farmers')) return post('/fields', input)
      const district = mock.districts.find((d) => d.id === input.districtId)!
      const acres = input.enteredUnit === 'ACRE' ? input.enteredValue : Math.round(input.enteredValue * district.bighaToAcre * 100) / 100
      const field: Field = { id: Date.now(), acres, ...input }
      mock.fields.push(field)
      return wait(field)
    },
  },

  groups: {
    list: (): Promise<(FarmerGroup & { leaderName?: string; members: Farmer[] })[]> => {
      if (live('farmers')) return get('/groups')
      return wait(
        mock.groups.map((g) => ({
          ...g,
          leaderName: mock.farmers.find((f) => f.id === g.leaderFarmerId)?.name,
          members: mock.farmers.filter((f) => g.memberIds.includes(f.id)),
        })),
      )
    },
    /** Every member with their fields, for booking the whole group at once. */
    members: (groupId: Id): Promise<{ farmer: Farmer; fields: Field[] }[]> => {
      if (live('farmers')) return get(`/groups/${groupId}/members`)
      const g = mock.groups.find((x) => x.id === groupId)
      return wait((g?.memberIds ?? []).map((id) => ({ farmer: mock.farmers.find((f) => f.id === id)!, fields: mock.fields.filter((f) => f.farmerId === id) })))
    },
    create: (input: Omit<FarmerGroup, 'id'>): Promise<FarmerGroup> => {
      if (live('farmers')) return post('/groups', input)
      const g = { id: Date.now(), ...input }
      mock.groups.push(g)
      return wait(g)
    },
  },

  districts: { list: (): Promise<District[]> => (!live('farmers') ? wait(mock.districts) : get('/districts')) },
  villages: { list: (): Promise<Village[]> => (!live('farmers') ? wait(mock.villages) : get('/villages')) },
  machines: { list: (): Promise<Machine[]> => (!live('bookings') ? wait(mock.machines) : get('/machines')) },

  operators: { list: (): Promise<{ id: Id; name: string; phone: string }[]> => (!live('farmers') ? wait(mock.operators) : get('/operators')) },

  bookings: {
    list: (params: { date?: string; status?: string } = {}): Promise<Paged<Booking>> =>
      !live('bookings')
        ? wait({ items: mock.bookings, total: mock.bookings.length })
        : get<Paged<ApiBooking>>('/bookings', { limit: 1000, ...params }).then((r) => ({ ...r, items: r.items.map(fromApiBooking) })),
    /** Start times on one day with a machine (and tractor) and an operator free. Only these are offered. */
    freeSlots: (params: { machineType: string; date: string; villageId: Id; estQty: number }): Promise<FreeSlot[]> =>
      !live('bookings') ? wait([]) : get<FreeSlot[]>('/bookings/free-slots', params),
    /** Live clash check while the form is filled. null = all free. */
    check: (input: NewBooking): Promise<Clash | null> => (!live('bookings') ? wait(checkClash(input), 120) : post('/bookings/check', toApiBookingBody(input))),
    /** One booking per line. Rejects with status 409 and details.clash if anything is double-booked. */
    create: (input: NewBooking): Promise<{ bookings: Booking[]; messages: BookingMessage[] }> => {
      if (live('bookings'))
        return post<{ bookings: ApiBooking[]; messages: (Omit<BookingMessage, 'text'> & { textHi: string; textEn: string })[] }>('/bookings', toApiBookingBody(input)).then((r) => ({
          bookings: r.bookings.map(fromApiBooking),
          messages: r.messages.map(({ textHi, textEn, ...m }) => ({ ...m, text: textHi || textEn })),
        }))
      if (NEEDS_TRACTOR.includes(input.machineType) && input.start && !input.tractorId)
        return Promise.reject({ error: 'This machine needs a tractor', details: { tractorId: 'required' } })
      const clash = checkClash(input)
      if (clash) return Promise.reject({ error: 'Double booking', status: 409, details: { clash } })
      let token = Math.max(...mock.bookings.map((b) => b.token)) + 1
      const slots = input.start ? plan(input) : input.lines.map((l) => ({ ...l, start: null, end: null }))
      const machine = mock.machines.find((m) => m.id === input.machineId)
      const tractor = mock.machines.find((m) => m.id === input.tractorId)
      const created: Booking[] = slots.map((s) => {
        const farmer = mock.farmers.find((f) => f.id === s.farmerId)!
        const field = mock.fields.find((f) => f.id === s.fieldId)
        const b: Booking = {
          id: Date.now() + token, token: token++, farmerId: s.farmerId, fieldId: s.fieldId, groupId: input.groupId ?? null,
          crop: field?.crop ?? 'SOYBEAN', machineType: input.machineType, machineId: input.machineId ?? null, tractorId: input.tractorId ?? null,
          operatorId: input.operatorId ?? null, start: s.start, end: s.end, travelMinutesBefore: TRAVEL_MINUTES, unit: input.unit, rate: input.rate,
          estQty: s.qty, status: input.start ? 'CONFIRMED' : 'WAITING_RAIN', priceOverrideReason: input.priceOverrideReason ?? null,
          farmerName: farmer.name, villageName: mock.villages.find((v) => v.id === (field?.villageId ?? farmer.villageId))?.name,
          machineName: machine ? (tractor ? `${machine.name} + ${tractor.name}` : machine.name) : '—',
          operatorName: mock.operators.find((o) => o.id === input.operatorId)?.name ?? '—',
        }
        mock.bookings.push(b)
        return b
      })
      const messages = created.map((b) => {
        const farmer = mock.farmers.find((f) => f.id === b.farmerId)!
        return { farmerName: farmer.name, phone: farmer.phone, token: b.token, text: bookingMessage({ lang: farmer.language, name: farmer.name, type: b.machineType, village: b.villageName, token: b.token, start: b.start }) }
      })
      return wait({ bookings: created, messages }, 500)
    },
    setStatus: (id: Id, status: Booking['status']): Promise<Booking> => {
      if (live('bookings')) {
        // Athul's API: only CONFIRMED here; the operator's phone sets IN_PROGRESS and DONE.
        if (status === 'CONFIRMED') return http.patch<ApiBooking>(`/bookings/${id}`, { status }).then((r) => fromApiBooking(r.data))
        if (status === 'CANCELLED') return post<ApiBooking>(`/bookings/${id}/cancel`, { reason: 'Cancelled by the manager' }).then(fromApiBooking)
        return Promise.reject({ error: "The operator starts and finishes the job on their phone." })
      }
      const b = mock.bookings.find((x) => x.id === id)!
      b.status = status
      return wait(b, 150)
    },
  },

  requests: {
    list: (): Promise<Paged<Request>> =>
      !live('bookings') ? wait({ items: [...mock.requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), total: mock.requests.length }) : get('/requests', { limit: 200 }),
    /** Logs a request. A MISSED_CALL also creates the Hindi auto-reply SMS on the backend. */
    create: (input: { source: RequestSource; phone: string; note?: string }): Promise<Request> => {
      if (live('bookings')) return post('/requests', input)
      const farmer = mock.farmers.find((f) => f.phone === input.phone)
      const r: Request = { id: Date.now(), status: 'NEW', createdAt: new Date().toISOString(), farmerId: farmer?.id, farmerName: farmer?.name, ...input }
      mock.requests.unshift(r)
      return wait(r)
    },
    update: (id: Id, patch: Partial<Pick<Request, 'status' | 'closedReason' | 'lostDemand'>>): Promise<Request> => {
      if (live('bookings')) {
        // BOOKED is set by POST /bookings with requestId, not here.
        if (patch.status === 'BOOKED') return Promise.resolve({ id } as Request)
        return http.patch<Request>(`/requests/${id}`, patch).then((r) => r.data)
      }
      const r = mock.requests.find((x) => x.id === id)!
      Object.assign(r, patch, patch.status === 'CALLED_BACK' ? { calledBackAt: new Date().toISOString() } : {})
      return wait(r)
    },
  },

  /** Screens for the operator's phone. All scoped to the signed-in operator. */
  op: {
    // Offline mode: with no signal, the job list comes from the phone's saved copy and
    // start / stuck / finish / diesel are saved in the outbox with their real time (lib/outbox.ts).
    jobs: async (): Promise<Booking[]> => {
      const mine = () => { const me = mockMeId(); return cachedJobs().filter((b) => live('jobs') || b.operatorId === me).sort((a, b) => a.start!.localeCompare(b.start!)) }
      if (isOffline()) return wait(mine(), 150)
      const jobs = await opDirect.jobs()
      cacheJobs(jobs)
      return jobs
    },
    job: async (id: Id): Promise<Booking> => {
      if (isOffline()) {
        const saved = cachedJobs().find((j) => j.id === id)
        return saved ? wait(saved, 150) : Promise.reject({ error: 'No signal, and this job is not saved on the phone yet.' })
      }
      const job = await opDirect.job(id)
      cacheJobs([job])
      return job
    },
    start: (id: Id, photo: string, meter: number): Promise<Booking> => {
      if (!isOffline()) return opDirect.start(id, photo, meter)
      const at = new Date().toISOString()
      const job = updateCachedJob(id, { status: 'IN_PROGRESS', startedAt: at, startPhoto: photo, meterStart: meter })
      addToOutbox({ kind: 'start', jobId: id, label: `#${job?.token ?? id} started`, body: { photo, meter }, at })
      return wait(job!, 150)
    },
    stuck: (id: Id, minutes: number, reason: string): Promise<Booking> => {
      if (!isOffline()) return opDirect.stuck(id, minutes, reason)
      const at = new Date().toISOString()
      const old = cachedJobs().find((j) => j.id === id)
      const job = updateCachedJob(id, { stuck: [...(old?.stuck ?? []), { minutes, reason, at }] })
      addToOutbox({ kind: 'stuck', jobId: id, label: `#${job?.token ?? id} stuck ${minutes} min`, body: { minutes, reason }, at })
      return wait(job!, 150)
    },
    /** Step 1 of finishing with signal: save the readings and text the farmer the code. */
    sendCode: (id: Id, input: JobEnd): Promise<JobBill> => opDirect.end(id, input),
    /** Step 2: the farmer reads the code out. */
    confirmCode: (id: Id, otp: string): Promise<JobBill> => opDirect.confirm(id, { method: 'OTP', otp }),
    /** No signal for the code: the farmer taps yes on the operator's phone. Saved for later when offline. */
    finishOnScreen: async (id: Id, input: JobEnd, name: string): Promise<JobBill> => {
      if (!isOffline()) {
        await opDirect.end(id, input)
        return opDirect.confirm(id, { method: 'ON_SCREEN', name })
      }
      const at = new Date().toISOString()
      const old = cachedJobs().find((j) => j.id === id)!
      const job = updateCachedJob(id, { status: 'DONE', finishedAt: at, endPhoto: input.photo, meterEnd: input.endMeter, actualQty: input.acresDone, confirmedBy: 'ON_SCREEN' })!
      addToOutbox({ kind: 'finish', jobId: id, label: `#${job.token} finished`, body: { ...input, name }, at })
      return wait({ booking: job, amount: Math.round(mockQty(old, input) * job.rate) }, 150)
    },
    diesel: (input: { machineId: Id; litres: number; amount: number; engineHours: number; photo: string }): Promise<{ expectedLitres: number; flagged: boolean; queued?: boolean }> => {
      if (!isOffline()) return opDirect.diesel(input)
      addToOutbox({ kind: 'diesel', label: `Diesel ${input.litres} L`, body: input })
      return wait({ expectedLitres: 0, flagged: false, queued: true }, 150)
    },
    /** Sends one saved offline action. `at` is when it really happened. Finish = /end, then /confirm ON_SCREEN. */
    sendSaved: async (item: OutboxItem): Promise<unknown> => {
      const at = item.at
      if (item.kind === 'start') { const x = item.body as { photo: string; meter: number }; return opDirect.start(item.jobId!, x.photo, x.meter, at) }
      if (item.kind === 'stuck') { const x = item.body as { minutes: number; reason: string }; return opDirect.stuck(item.jobId!, x.minutes, x.reason, at) }
      if (item.kind === 'finish') {
        const { name, ...end } = item.body as unknown as JobEnd & { name: string }
        await opDirect.end(item.jobId!, end, at)
        return opDirect.confirm(item.jobId!, { method: 'ON_SCREEN', name }, at)
      }
      return opDirect.diesel(item.body as never, at)
    },
    pay: (): Promise<PayWeek> => {
      if (live('jobs') || live('money')) return get('/op/pay')
      const hours = [9, 8.5, 10, 7, 9.5, 6]
      const days = hours.map((h, i) => { const d = new Date(); d.setDate(d.getDate() - (hours.length - 1 - i)); return { date: d.toISOString(), hours: h } })
      const totalHours = hours.reduce((a, b) => a + b, 0)
      const next = new Date(); next.setDate(next.getDate() + ((6 - next.getDay() + 7) % 7 || 7))
      return wait({ hourlyPay: 120, days, totalHours, amount: totalHours * 120, payDay: next.toISOString() })
    },
    breakdown: async (input: { machineId: Id; partId: Id | null; note: string; photo: string | null }): Promise<{ part?: Part; inStock: boolean; mechanicName: string; affectedTokens: number[] }> => {
      if (live('jobs') || live('fleet')) {
        const r = await post<{ part: A.ApiPart | null; inStock: boolean; mechanicName: string | null; affectedTokens: number[] }>('/op/breakdown', { machineId: input.machineId, description: input.note || 'Reported from field', partId: input.partId || undefined, photoUrl: input.photo || undefined })
        return { part: r.part ? A.fromApiPart(r.part) : undefined, inStock: r.inStock, mechanicName: r.mechanicName ?? 'Mechanic', affectedTokens: r.affectedTokens }
      }
      const part = mock.parts.find((p) => p.id === input.partId)
      const affected = mock.bookings.filter((b) => (b.machineId === input.machineId || b.tractorId === input.machineId) && b.status === 'CONFIRMED').map((b) => b.token)
      const m = mock.machines.find((x) => x.id === input.machineId)
      if (m) m.status = 'BROKEN'
      const me = mock.users.find((u) => u.id === mockMeId())
      mock.breakdowns.unshift({ id: Date.now(), machineId: input.machineId, partId: input.partId || null, note: input.note || 'Reported from field', reportedBy: me?.name ?? 'Operator', at: new Date().toISOString(), status: 'OPEN', affectedTokens: affected })
      return wait({ part, inStock: !!part && part.qty > 0, mechanicName: 'Dhananjay Krishna', affectedTokens: affected }, 500)
    },
  },

  khata: {
    list: (): Promise<KhataRow[]> => {
      if (live('money')) return get('/khata')
      return wait(mock.farmers.map(khataRow).sort((a, b) => b.balance - a.balance))
    },
    bill: (farmerId: Id): Promise<FarmerBill> => (!live('money') ? wait(billFor(farmerId)) : get<A.ApiBill>(`/khata/${farmerId}`).then(A.fromApiBill)),
    pay: (farmerId: Id, input: { amount: number; method: PayMethod; note?: string; expectedMandiDate?: string }): Promise<unknown> => {
      const mandi = input.method === 'AFTER_MANDI'
      // AFTER_MANDI is a promise to pay by a date, not money received: no amount, and the balance stays.
      if (live('money')) return post(`/khata/${farmerId}/payments`, { ...input, amount: mandi ? undefined : input.amount, note: input.note || undefined })
      if (mandi) return wait(null)
      const row = khataRow(mock.farmers.find((f) => f.id === farmerId)!)
      if (input.amount > row.balance) return Promise.reject({ error: `More than the ₹${row.balance} owed`, details: { amount: 'too_much' } })
      const entry: LedgerEntry = { id: Date.now(), farmerId, date: new Date().toISOString(), kind: 'PAYMENT', text: input.note || 'Paid', amount: -input.amount, method: input.method }
      mock.ledger.push(entry)
      return wait(entry)
    },
    /** Queues the reminder SMS. Backend skips anyone reminded in the last 3 days. */
    remind: (farmerIds: Id[]): Promise<{ sent: number; skipped: number }> => {
      if (live('money')) return post('/khata/reminders', { farmerIds })
      let sent = 0
      let skipped = 0
      for (const id of farmerIds) {
        const last = mock.reminders[id]
        if (last && Date.now() - new Date(last).getTime() < 3 * 86_400_000) skipped++
        else { mock.reminders[id] = new Date().toISOString(); sent++ }
      }
      return wait({ sent, skipped })
    },
    /** Public bill for the farmer's link. No login. */
    publicBill: (token: string): Promise<FarmerBill> => {
      if (live('money')) return get<A.ApiBill>(`/public/bill/${token}`).then(A.fromApiBill)
      const id = Number(token.replace('b', ''))
      return mock.farmers.some((f) => f.id === id) ? wait(billFor(id)) : Promise.reject({ error: 'Bill not found' })
    },
  },

  tools: {
    list: (): Promise<{ tools: SmallTool[]; rentals: ToolRental[] }> => {
      if (live('money')) return get<A.ApiTools>('/tools').then(A.fromApiTools)
      const rentals = mock.rentals.filter((r) => !r.returnedAt).map((r) => {
        const f = mock.farmers.find((x) => x.id === r.farmerId)
        return { ...r, toolName: mock.tools.find((t) => t.id === r.toolId)?.name, farmerName: f?.name, farmerPhone: f?.phone }
      })
      return wait({ tools: mock.tools, rentals })
    },
    /** The condition and photo are the proof if the farmer later says the tool was already damaged. */
    rent: (input: { toolId: Id; farmerId: Id; days: number; condition: string; photo: string }): Promise<ToolRental> => {
      if (live('money')) return post('/tools/rentals', { toolId: input.toolId, farmerId: input.farmerId, days: input.days, outCondition: input.condition, outPhoto: input.photo })
      const tool = mock.tools.find((t) => t.id === input.toolId)!
      if (tool.status !== 'IN_STORE') return Promise.reject({ error: `${tool.name} is not in the store` })
      tool.status = 'OUT'
      const now = new Date()
      const r: ToolRental = { id: Date.now(), toolId: input.toolId, farmerId: input.farmerId, outAt: now.toISOString(), dueAt: new Date(now.getTime() + input.days * 86_400_000).toISOString(), deposit: TOOL_DEPOSIT }
      mock.rentals.push(r)
      return wait(r)
    },
    /** Rent and late fee go to the khata; damage comes out of the deposit, anything above it goes to the khata too. */
    giveBack: (rentalId: Id, input: { damage: number; damageNote?: string }): Promise<ReturnResult> => {
      if (live('money')) return post<Parameters<typeof A.fromApiReturn>[0]>(`/tools/rentals/${rentalId}/return`, { inCondition: input.damageNote?.trim() || 'Good', damage: input.damage }).then(A.fromApiReturn)
      const r = mock.rentals.find((x) => x.id === rentalId)!
      const now = new Date()
      const s = settleTool(r.outAt, r.dueAt, now, input.damage)
      Object.assign(r, { returnedAt: now.toISOString(), damage: s.damage, damageNote: input.damageNote })
      const tool = mock.tools.find((t) => t.id === r.toolId)!
      tool.status = s.damage > 0 ? 'DAMAGED' : 'IN_STORE'
      const add = (kind: LedgerEntry['kind'], text: string, amount: number) => amount > 0 && mock.ledger.push({ id: Date.now() + Math.random(), farmerId: r.farmerId, date: now.toISOString(), kind, text, amount })
      add('CHARGE', `${tool.name}, ${s.rentDays} days x ₹300`, s.rent)
      add('LATE_FEE', `${tool.name} returned ${s.lateDays} days late`, s.lateFee)
      add('DAMAGE', `${tool.name} damage above deposit`, s.extraDamage)
      return wait(s)
    },
  },

  parts: {
    list: (): Promise<Part[]> => (!live('fleet') ? wait(mock.parts) : get<A.ApiPart[]>('/parts').then((r) => r.map(A.fromApiPart))),
    adjust: (id: Id, delta: number): Promise<Part> => {
      if (live('fleet')) return post<A.ApiPart>(`/parts/${id}/adjust`, { delta }).then(A.fromApiPart)
      const p = mock.parts.find((x) => x.id === id)!
      if (p.qty + delta < 0) return Promise.reject({ error: 'Not enough in store' })
      p.qty += delta
      return wait(p, 120)
    },
    /** What the store needs before the season, from how many machines of each type we run. */
    preseason: (): Promise<{ part: Part; need: number; short: number }[]> => {
      if (live('fleet')) return get<{ part: A.ApiPart; need: number; short: number }[]>('/parts/preseason').then((r) => r.map((x) => ({ ...x, part: A.fromApiPart(x.part) })))
      return wait(mock.preseasonNeed.map((n) => {
        const part = mock.parts.find((p) => p.id === n.partId)!
        const count = part.forType === 'ANY' ? mock.machines.filter((m) => m.engineHours > 0).length : mock.machines.filter((m) => m.type === part.forType).length
        const need = Math.ceil(count * n.perMachine)
        return { part, need, short: Math.max(0, need - part.qty) }
      }))
    },
  },

  fleet: {
    machine: (id: Id): Promise<{ machine: Machine; services: ServiceRecord[]; fills: DieselFillRow[]; breakdowns: BreakdownReport[] }> => {
      if (live('fleet'))
        return get<{ machine: Machine; services: A.ApiService[]; fills: A.ApiDiesel[]; breakdowns: A.ApiBreakdown[] }>(`/machines/${id}`)
          .then((r) => ({ machine: r.machine, services: r.services.map(A.fromApiService), fills: r.fills.map(A.fromApiDiesel), breakdowns: r.breakdowns.map(A.fromApiBreakdown) }))
      const machine = mock.machines.find((m) => m.id === id)
      if (!machine) return Promise.reject({ error: 'Machine not found' })
      return wait({ machine, services: mock.services.filter((x) => x.machineId === id).sort((a, b) => b.at.localeCompare(a.at)), fills: mock.dieselFills.filter((x) => x.machineId === id), breakdowns: mock.breakdowns.filter((x) => x.machineId === id).map(joinBreakdown) })
    },
    service: (id: Id, note: string): Promise<Machine> => {
      if (live('fleet')) return post(`/machines/${id}/service`, { notes: note })
      const m = mock.machines.find((x) => x.id === id)!
      m.lastServiceAtHours = m.engineHours
      mock.services.push({ id: Date.now(), machineId: id, at: new Date().toISOString(), atHours: m.engineHours, note, by: 'Dhananjay Krishna' })
      return wait(m)
    },
    breakdowns: (): Promise<BreakdownReport[]> => (!live('fleet') ? wait(mock.breakdowns.map(joinBreakdown)) : get<A.ApiBreakdown[]>('/breakdowns').then((r) => r.map(A.fromApiBreakdown))),
    /** FIXING -> machine in repair; FIXED -> machine available again and the part comes out of the store. */
    setBreakdown: (id: Id, status: BreakdownReport['status']): Promise<BreakdownReport> => {
      // FIXING = repair started (machine goes to SERVICE); FIXED also takes one of the part from the store.
      if (live('fleet')) return patch<A.ApiBreakdown>(`/breakdowns/${id}`, status === 'FIXED' ? { status: 'FIXED' } : { repairStarted: true }).then(A.fromApiBreakdown)
      const b = mock.breakdowns.find((x) => x.id === id)!
      if (status === 'FIXED') {
        const part = mock.parts.find((p) => p.id === b.partId)
        if (part && part.qty < 1) return Promise.reject({ error: `${part.name} is not in store. Order it first.` })
        if (part) part.qty -= 1
        b.fixedAt = new Date().toISOString()
        mock.machines.find((m) => m.id === b.machineId)!.status = 'AVAILABLE'
      }
      b.status = status
      return wait(joinBreakdown(b))
    },
    diesel: (): Promise<DieselFillRow[]> => (live('fleet') ? get<A.ApiDiesel[]>('/diesel').then((r) => r.map(A.fromApiDiesel)) : wait(mock.dieselFills.map((f) => ({ ...f, machineName: mock.machines.find((m) => m.id === f.machineId)?.name })).sort((a, b) => b.at.localeCompare(a.at)))),
  },

  /** Public token board: tokens and villages only, no login. */
  queue: {
    board: (): Promise<QueueBoard> => {
      if (live('bookings'))
        return get<ApiQueue>('/queue').then(({ queues }) => ({
          working: queues.flatMap((q) => q.nowServing.map((x) => ({ ...x, machineType: q.machineType }))),
          next: queues.flatMap((q) => q.next.map((x) => ({ ...x, machineType: q.machineType }))).filter((x) => new Date(x.start!).toDateString() === new Date().toDateString()).sort((a, b) => a.start!.localeCompare(b.start!)),
          waiting: queues.flatMap((q) => q.waiting).filter((x) => x.reason === 'RAIN').length,
        }))
      const today = mock.bookings.filter((b) => b.start && new Date(b.start).toDateString() === new Date().toDateString()).sort((a, b) => a.start!.localeCompare(b.start!))
      return wait({
        working: today.filter((b) => b.status === 'IN_PROGRESS'),
        next: today.filter((b) => b.status === 'CONFIRMED'),
        waiting: mock.bookings.filter((b) => b.status === 'WAITING_RAIN').length,
      })
    },
  },

  rain: { totals: (): Promise<RainTotal[]> => (!live('bookings') ? wait(mock.rain) : get('/rain')) },
}

export const demoAccounts = mock.users
