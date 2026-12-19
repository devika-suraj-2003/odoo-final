// Every screen talks to the backend through this file only.
// VITE_USE_MOCK=true -> mock data; false -> Athul's API at VITE_API_URL.
import axios, { AxiosError } from 'axios'
import type { Id, BreakdownReport, DieselFill as DieselFillRow, ServiceRecord, ReturnResult, SmallTool, ToolRental, FarmerBill, KhataRow, LedgerEntry, PayMethod, Part, PayWeek, ApiError, Role, Booking, District, Farmer, FarmerDetail, FarmerGroup, Field, Machine, Paged, RainTotal, Request, RequestSource, TodaySummary, User, Village } from '@/types'
import * as mock from './mock/data'
import { addToOutbox, cacheJobs, cachedJobs, isOffline, updateCachedJob, type OutboxItem } from '@/lib/outbox'
import { settleTool, TOOL_DEPOSIT, bookingMessage, NEEDS_TRACTOR, TRAVEL_MINUTES, workHours } from '@/lib/booking'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'
/**
 * Parts of the real API that are ready, while the rest stays on demo data.
 * VITE_LIVE=auth,farmers  -> login and farmers come from Athul's backend, everything else is mock.
 * VITE_USE_MOCK=false     -> everything is live.
 */
const LIVE = new Set((import.meta.env.VITE_LIVE ?? '').split(',').map((s: string) => s.trim()).filter(Boolean))
export const live = (part: 'auth' | 'farmers') => !USE_MOCK || LIVE.has(part)
export const SIGNUP_OPEN = !live('auth')
const MOCK_ID_KEY = 'dharti.mockId'
/** The signed-in user's id in the demo data. With live login, the demo user with the same phone. */
export function mockMeId(): Id | undefined {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token?.startsWith('mock-')) return toIdLocal(token.slice(5))
  return toIdLocal(localStorage.getItem(MOCK_ID_KEY) ?? undefined)
}
const toIdLocal = (v?: string) => (v === undefined || v === '' ? undefined : /^\d+$/.test(v) ? Number(v) : v)
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api'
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

export const wait = <T,>(value: T, ms = 350) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), ms))
export const get = <T,>(url: string, params?: object) => http.get<T>(url, { params }).then((r) => r.data)
export const post = <T,>(url: string, body?: unknown) => http.post<T>(url, body).then((r) => r.data)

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
}
export interface Clash {
  token: number
  what: 'machine' | 'tractor' | 'operator'
  name: string
  start: string
  end: string
  /** earliest start where the whole job fits */
  nextFree: string
}
export interface BookingMessage {
  farmerName: string
  phone: string
  token: number
  text: string
}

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
  let tryInput = { ...input, start: addMin(first.end, TRAVEL_MINUTES) }
  for (let i = 0; i < 30; i++) {
    const c = findClash(tryInput)
    if (!c) break
    tryInput = { ...tryInput, start: addMin(c.end, TRAVEL_MINUTES) }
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

/** Operator actions that always talk to the server. api.op wraps these with offline mode. */
const opDirect = {
  jobs: (): Promise<Booking[]> => {
    if (!USE_MOCK) return get('/op/jobs')
    const me = mockMeId()
    return wait(mock.bookings.filter((b) => b.operatorId === me && b.start && b.status !== 'CANCELLED').sort((a, b) => a.start!.localeCompare(b.start!)).map(joinJob))
  },
  job: (id: Id): Promise<Booking> => {
    if (!USE_MOCK) return get(`/op/jobs/${id}`)
    const b = mock.bookings.find((x) => x.id === id)
    return b ? wait(joinJob(b)) : Promise.reject({ error: 'Job not found' })
  },
  start: (id: Id, photo: string, at?: string): Promise<Booking> => {
    if (!USE_MOCK) return post(`/op/jobs/${id}/start`, { photo, at })
    const b = mock.bookings.find((x) => x.id === id)!
    Object.assign(b, { status: 'IN_PROGRESS', startedAt: at ?? new Date().toISOString(), startPhoto: photo })
    return wait(joinJob(b))
  },
  stuck: (id: Id, minutes: number, reason: string, at?: string): Promise<Booking> => {
    if (!USE_MOCK) return post(`/op/jobs/${id}/stuck`, { minutes, reason, at })
    const b = mock.bookings.find((x) => x.id === id)!
    b.stuck = [...(b.stuck ?? []), { minutes, reason, at: at ?? new Date().toISOString() }]
    return wait(joinJob(b))
  },
  finish: (id: Id, input: { photo: string; actualQty: number; confirmedBy: 'OTP' | 'ON_SCREEN'; otp?: string }, at?: string): Promise<{ booking: Booking; amount: number }> => {
    if (!USE_MOCK) {
      // Real API: /end saves the readings (and sends the OTP), then /confirm closes the job.
      // Offline jobs arrive here with confirmedBy ON_SCREEN and the time they really happened.
      const cached = cachedJobs().find((j) => j.id === id) as (Booking & { job?: { startMeter?: number } }) | undefined
      const startMeter = cached?.job?.startMeter
      const end = { acresDone: input.actualQty, endMeter: cached?.unit === 'HOUR' && startMeter !== undefined ? startMeter + input.actualQty : undefined, photoUrl: input.photo, at }
      const confirm = input.confirmedBy === 'OTP'
        ? { confirmMethod: 'OTP', otp: input.otp, at }
        : { confirmMethod: 'ON_SCREEN', confirmedByName: cached?.farmerName ?? 'Farmer', at }
      return post(`/op/jobs/${id}/end`, end).then(() => post(`/op/jobs/${id}/confirm`, confirm))
    }
    if (input.confirmedBy === 'OTP' && input.otp !== '1234') return Promise.reject({ error: 'Wrong code. Ask the farmer to read it again.', details: { otp: 'wrong' }, status: 400 })
    const b = mock.bookings.find((x) => x.id === id)!
    if (b.status === 'DONE') return wait({ booking: joinJob(b), amount: Math.round((b.actualQty ?? input.actualQty) * b.rate) })
    Object.assign(b, { status: 'DONE', finishedAt: at ?? new Date().toISOString(), endPhoto: input.photo, actualQty: input.actualQty, confirmedBy: input.confirmedBy })
    mock.ledger.push({ id: Date.now(), farmerId: b.farmerId, date: b.finishedAt!, kind: 'CHARGE', text: `${b.machineName}, ${input.actualQty} ${b.unit === 'HOUR' ? 'hours' : 'acres'}`, amount: Math.round(input.actualQty * b.rate), bookingToken: b.token, photos: [b.startPhoto, b.endPhoto].filter(Boolean) as string[] })
    return wait({ booking: joinJob(b), amount: Math.round(input.actualQty * b.rate) })
  },
  diesel: (input: { machineId: Id; litres: number; amount: number; engineHours: number; photo: string }, at?: string): Promise<{ expectedLitres: number; flagged: boolean }> => {
    if (!USE_MOCK) return post('/op/diesel', { ...input, at })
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
    register: (input: RegisterInput): Promise<{ token: string; user: User }> => {
      if (live('auth')) return Promise.reject({ error: 'Ask the owner or manager to add you. There is no public sign-up.' })
      if (mockUsers().some((u) => u.phone === input.phone))
        return Promise.reject({ error: 'An account with this phone number already exists' })
      const user = { id: Date.now(), name: input.name, phone: input.phone, role: input.role }
      const saved = JSON.parse(localStorage.getItem(MOCK_USERS_KEY) ?? '[]')
      localStorage.setItem(MOCK_USERS_KEY, JSON.stringify([...saved, { ...user, password: input.password }]))
      return wait({ token: `mock-${user.id}`, user })
    },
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
      USE_MOCK
        ? wait({
            bookingsToday: mock.bookings.filter((b) => b.start).length,
            machinesOut: mock.machines.filter((m) => m.status === 'BUSY').length + 2,
            toolsOverdue: 4,
            unpaidThisWeek: 38400,
            jobs: mock.bookings,
            alerts: mock.alerts,
          })
        : get('/dashboard/today'),
  },

  farmers: {
    list: (params: { search?: string; villageId?: Id } = {}): Promise<Paged<Farmer>> => {
      if (live('farmers')) return get('/farmers', params)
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
  machines: { list: (): Promise<Machine[]> => (USE_MOCK ? wait(mock.machines) : get('/machines')) },

  operators: { list: (): Promise<{ id: Id; name: string; phone: string }[]> => (!live('farmers') ? wait(mock.operators) : get('/operators')) },

  bookings: {
    list: (params: { date?: string; status?: string } = {}): Promise<Paged<Booking>> =>
      USE_MOCK ? wait({ items: mock.bookings, total: mock.bookings.length }) : get('/bookings', params),
    /** Live clash check while the form is filled. null = all free. */
    check: (input: NewBooking): Promise<Clash | null> => (USE_MOCK ? wait(checkClash(input), 120) : post('/bookings/check', input)),
    /** One booking per line. Rejects with status 409 and details.clash if anything is double-booked. */
    create: (input: NewBooking): Promise<{ bookings: Booking[]; messages: BookingMessage[] }> => {
      if (!USE_MOCK) return post('/bookings', input)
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
      if (!USE_MOCK) return http.patch<Booking>(`/bookings/${id}`, { status }).then((r) => r.data)
      const b = mock.bookings.find((x) => x.id === id)!
      b.status = status
      return wait(b, 150)
    },
  },

  requests: {
    list: (): Promise<Paged<Request>> =>
      USE_MOCK ? wait({ items: [...mock.requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), total: mock.requests.length }) : get('/requests'),
    /** Logs a request. A MISSED_CALL also creates the Hindi auto-reply SMS on the backend. */
    create: (input: { source: RequestSource; phone: string; note?: string }): Promise<Request> => {
      if (!USE_MOCK) return post('/requests', input)
      const farmer = mock.farmers.find((f) => f.phone === input.phone)
      const r: Request = { id: Date.now(), status: 'NEW', createdAt: new Date().toISOString(), farmerId: farmer?.id, farmerName: farmer?.name, ...input }
      mock.requests.unshift(r)
      return wait(r)
    },
    update: (id: Id, patch: Partial<Pick<Request, 'status' | 'closedReason' | 'lostDemand'>>): Promise<Request> => {
      if (!USE_MOCK) return http.patch<Request>(`/requests/${id}`, patch).then((r) => r.data)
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
      const mine = () => { const me = mockMeId(); return cachedJobs().filter((b) => !USE_MOCK || b.operatorId === me).sort((a, b) => a.start!.localeCompare(b.start!)) }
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
    start: (id: Id, photo: string): Promise<Booking> => {
      if (!isOffline()) return opDirect.start(id, photo)
      const at = new Date().toISOString()
      const job = updateCachedJob(id, { status: 'IN_PROGRESS', startedAt: at, startPhoto: photo })
      addToOutbox({ kind: 'start', jobId: id, label: `#${job?.token ?? id} started`, body: { photo }, at })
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
    /** Farmer confirms with the SMS code, or by tapping yes on the operator's phone when there is no signal. */
    finish: (id: Id, input: { photo: string; actualQty: number; confirmedBy: 'OTP' | 'ON_SCREEN'; otp?: string }): Promise<{ booking: Booking; amount: number }> => {
      if (!isOffline()) return opDirect.finish(id, input)
      const at = new Date().toISOString()
      const job = updateCachedJob(id, { status: 'DONE', finishedAt: at, endPhoto: input.photo, actualQty: input.actualQty, confirmedBy: 'ON_SCREEN' })!
      addToOutbox({ kind: 'finish', jobId: id, label: `#${job.token} finished`, body: { ...input, confirmedBy: 'ON_SCREEN', otp: undefined }, at })
      return wait({ booking: job, amount: Math.round(input.actualQty * job.rate) }, 150)
    },
    diesel: (input: { machineId: Id; litres: number; amount: number; engineHours: number; photo: string }): Promise<{ expectedLitres: number; flagged: boolean; queued?: boolean }> => {
      if (!isOffline()) return opDirect.diesel(input)
      addToOutbox({ kind: 'diesel', label: `Diesel ${input.litres} L`, body: input })
      return wait({ expectedLitres: 0, flagged: false, queued: true }, 150)
    },
    /** Sends one saved offline action. `at` is when it really happened. */
    sendSaved: (item: OutboxItem): Promise<unknown> => {
      const b = item.body as never
      const at = item.at
      if (item.kind === 'start') return opDirect.start(item.jobId!, (b as { photo: string }).photo, at)
      if (item.kind === 'stuck') { const x = b as { minutes: number; reason: string }; return opDirect.stuck(item.jobId!, x.minutes, x.reason, at) }
      if (item.kind === 'finish') return opDirect.finish(item.jobId!, b, at)
      return opDirect.diesel(b, at)
    },
    pay: (): Promise<PayWeek> => {
      if (!USE_MOCK) return get('/op/pay')
      const hours = [9, 8.5, 10, 7, 9.5, 6]
      const days = hours.map((h, i) => { const d = new Date(); d.setDate(d.getDate() - (hours.length - 1 - i)); return { date: d.toISOString(), hours: h } })
      const totalHours = hours.reduce((a, b) => a + b, 0)
      const next = new Date(); next.setDate(next.getDate() + ((6 - next.getDay() + 7) % 7 || 7))
      return wait({ hourlyPay: 120, days, totalHours, amount: totalHours * 120, payDay: next.toISOString() })
    },
    breakdown: (input: { machineId: Id; partId: Id | null; note: string; photo: string | null }): Promise<{ part?: Part; inStock: boolean; mechanicName: string; affectedTokens: number[] }> => {
      if (!USE_MOCK) return post('/op/breakdown', input)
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
      if (!USE_MOCK) return get('/khata')
      return wait(mock.farmers.map(khataRow).sort((a, b) => b.balance - a.balance))
    },
    bill: (farmerId: Id): Promise<FarmerBill> => (USE_MOCK ? wait(billFor(farmerId)) : get(`/khata/${farmerId}`)),
    pay: (farmerId: Id, input: { amount: number; method: PayMethod; note?: string }): Promise<LedgerEntry> => {
      if (!USE_MOCK) return post(`/khata/${farmerId}/payments`, input)
      const row = khataRow(mock.farmers.find((f) => f.id === farmerId)!)
      if (input.amount > row.balance) return Promise.reject({ error: `More than the ₹${row.balance} owed`, details: { amount: 'too_much' } })
      const entry: LedgerEntry = { id: Date.now(), farmerId, date: new Date().toISOString(), kind: 'PAYMENT', text: input.note || 'Paid', amount: -input.amount, method: input.method }
      mock.ledger.push(entry)
      return wait(entry)
    },
    /** Queues the reminder SMS. Backend skips anyone reminded in the last 3 days. */
    remind: (farmerIds: Id[]): Promise<{ sent: number; skipped: number }> => {
      if (!USE_MOCK) return post('/khata/reminders', { farmerIds })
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
      if (!USE_MOCK) return get(`/public/bill/${token}`)
      const id = Number(token.replace('b', ''))
      return mock.farmers.some((f) => f.id === id) ? wait(billFor(id)) : Promise.reject({ error: 'Bill not found' })
    },
  },

  tools: {
    list: (): Promise<{ tools: SmallTool[]; rentals: ToolRental[] }> => {
      if (!USE_MOCK) return get('/tools')
      const rentals = mock.rentals.filter((r) => !r.returnedAt).map((r) => {
        const f = mock.farmers.find((x) => x.id === r.farmerId)
        return { ...r, toolName: mock.tools.find((t) => t.id === r.toolId)?.name, farmerName: f?.name, farmerPhone: f?.phone }
      })
      return wait({ tools: mock.tools, rentals })
    },
    rent: (input: { toolId: Id; farmerId: Id; days: number }): Promise<ToolRental> => {
      if (!USE_MOCK) return post('/tools/rentals', input)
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
      if (!USE_MOCK) return post(`/tools/rentals/${rentalId}/return`, input)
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
    list: (): Promise<Part[]> => (USE_MOCK ? wait(mock.parts) : get('/parts')),
    adjust: (id: Id, delta: number): Promise<Part> => {
      if (!USE_MOCK) return post(`/parts/${id}/adjust`, { delta })
      const p = mock.parts.find((x) => x.id === id)!
      if (p.qty + delta < 0) return Promise.reject({ error: 'Not enough in store' })
      p.qty += delta
      return wait(p, 120)
    },
    /** What the store needs before the season, from how many machines of each type we run. */
    preseason: (): Promise<{ part: Part; need: number; short: number }[]> => {
      if (!USE_MOCK) return get('/parts/preseason')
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
      if (!USE_MOCK) return get(`/machines/${id}`)
      const machine = mock.machines.find((m) => m.id === id)
      if (!machine) return Promise.reject({ error: 'Machine not found' })
      return wait({ machine, services: mock.services.filter((x) => x.machineId === id).sort((a, b) => b.at.localeCompare(a.at)), fills: mock.dieselFills.filter((x) => x.machineId === id), breakdowns: mock.breakdowns.filter((x) => x.machineId === id).map(joinBreakdown) })
    },
    service: (id: Id, note: string): Promise<Machine> => {
      if (!USE_MOCK) return post(`/machines/${id}/service`, { note })
      const m = mock.machines.find((x) => x.id === id)!
      m.lastServiceAtHours = m.engineHours
      mock.services.push({ id: Date.now(), machineId: id, at: new Date().toISOString(), atHours: m.engineHours, note, by: 'Dhananjay Krishna' })
      return wait(m)
    },
    breakdowns: (): Promise<BreakdownReport[]> => (USE_MOCK ? wait(mock.breakdowns.map(joinBreakdown)) : get('/breakdowns')),
    /** FIXING -> machine in repair; FIXED -> machine available again and the part comes out of the store. */
    setBreakdown: (id: Id, status: BreakdownReport['status']): Promise<BreakdownReport> => {
      if (!USE_MOCK) return http.patch<BreakdownReport>(`/breakdowns/${id}`, { status }).then((r) => r.data)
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
    diesel: (): Promise<DieselFillRow[]> => (USE_MOCK ? wait(mock.dieselFills.map((f) => ({ ...f, machineName: mock.machines.find((m) => m.id === f.machineId)?.name })).sort((a, b) => b.at.localeCompare(a.at))) : get('/diesel')),
  },

  rain: { totals: (): Promise<RainTotal[]> => (USE_MOCK ? wait(mock.rain) : get('/rain')) },
}

export const demoAccounts = mock.users
