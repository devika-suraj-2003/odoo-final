// Owner and admin screens: rain, dashboard, finance, payroll, messages, settings, passbook.
import { addDays, format } from 'date-fns'
import type { Id, Booking, Machine, MachineType, Paged } from '@/types'
import { STANDARD_RATES } from '@/types'
import { bookingMessage, RAIN_THRESHOLD_MM, TOOL_DEPOSIT, workHours } from '@/lib/booking'
import { fromApiBooking, get, live, post, USE_MOCK, wait } from './api'
import * as mock from './mock/data'

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

export interface RainLog { id: Id; districtId: Id; mm: number; at: string; by: string }
export interface SentMessage { id: Id; at: string; farmerName: string; phone: string; event: string; channel: 'SMS' | 'WHATSAPP'; status: 'SENT' | 'QUEUED' | 'FAILED'; text: string }
export interface Loan { id: Id; machine: string; lender: string; principal: number; emi: number; months: number; paidMonths: number; nextDue: string }
export interface Subsidy { id: Id; scheme: string; machine: string; amount: number; status: 'APPLIED' | 'VERIFIED' | 'SANCTIONED' | 'RECEIVED'; updatedAt: string }
export interface PayRow { operatorId: Id; name: string; hours: number; stuckMinutes: number; rate: number; amount: number; paid: boolean }
export interface Settings { season: 'KHARIF' | 'RABI'; rates: Record<'KHARIF' | 'RABI', Record<MachineType, number>>; toolRate: number; deposit: number; rainThreshold: number; bigha: { districtId: Id; name: string; acresPerBigha: number }[]; smsPhone: string }

const rainLog: RainLog[] = [
  { id: 1, districtId: 1, mm: 22, at: daysAgo(6), by: 'Athul V' },
  { id: 2, districtId: 2, mm: 35, at: daysAgo(5), by: 'Athul V' },
  { id: 3, districtId: 1, mm: 42, at: daysAgo(2), by: 'Athul V' },
  { id: 4, districtId: 2, mm: 46, at: daysAgo(1), by: 'Athul V' },
]
const messages: SentMessage[] = [
  { id: 1, at: daysAgo(0.02), farmerName: 'Shivram Patel', phone: '9893011122', event: 'BOOKED', channel: 'SMS', status: 'SENT', text: 'राम राम Shivram जी, आपका ट्रैक्टर-रोटावेटर 19/12 को सुबह 6:00 बजे Sanwer पहुँचेगा। टोकन #101। - धरती कृषि सेवा' },
  { id: 2, at: daysAgo(0.12), farmerName: '98930 11130', phone: '9893011130', event: 'MISSED_CALL', channel: 'SMS', status: 'SENT', text: 'राम राम, आपका कॉल मिला। टोकन #R1। हम 2 घंटे में वापस कॉल करेंगे। - धरती कृषि सेवा' },
  { id: 3, at: daysAgo(1), farmerName: 'Kailash Mandloi', phone: '9893011123', event: 'REMINDER', channel: 'SMS', status: 'SENT', text: 'राम राम Kailash जी, धरती कृषि सेवा में आपका ₹10,800 बाकी है। सुविधा अनुसार UPI या नकद से चुका दें। धन्यवाद।' },
  { id: 4, at: daysAgo(1.2), farmerName: 'Rukmani Devi', phone: '9893011127', event: 'WAITING_RAIN', channel: 'SMS', status: 'SENT', text: 'राम राम Rukmani जी, आपकी बुकिंग दर्ज है। 100 मिमी बारिश होते ही आपका सीड ड्रिल आएगा। टोकन #104। - धरती कृषि सेवा' },
  { id: 5, at: daysAgo(2), farmerName: 'Lakhan Gurjar', phone: '9893011129', event: 'TOOL_LATE', channel: 'WHATSAPP', status: 'SENT', text: 'राम राम Lakhan जी, Battery sprayer 2 लौटाने की तारीख़ निकल गई। देरी पर ₹300 रोज़ लगता है।' },
  { id: 6, at: daysAgo(2.1), farmerName: 'Geeta Bai Solanki', phone: '9893011124', event: 'BILL', channel: 'SMS', status: 'FAILED', text: 'राम राम Geeta जी, आपका बिल ₹2,000। बिल देखें: dharti.app/bill/b3' },
]
const loans: Loan[] = [
  { id: 1, machine: 'Harvester 2', lender: 'SBI Agri Term Loan', principal: 2400000, emi: 52000, months: 60, paidMonths: 22, nextDue: addDays(new Date(), 6).toISOString() },
  { id: 2, machine: 'Tractor 7 + 8', lender: 'Mahindra Finance', principal: 1300000, emi: 31500, months: 48, paidMonths: 9, nextDue: addDays(new Date(), 12).toISOString() },
  { id: 3, machine: 'Seed drills (5)', lender: 'Cooperative Bank Indore', principal: 450000, emi: 11200, months: 48, paidMonths: 31, nextDue: addDays(new Date(), 2).toISOString() },
]
const subsidies: Subsidy[] = [
  { id: 1, scheme: 'SMAM (Custom Hiring Centre)', machine: 'Straw Reaper 1, 2', amount: 400000, status: 'SANCTIONED', updatedAt: daysAgo(9) },
  { id: 2, scheme: 'MP e-Krishi Yantra Anudan', machine: 'Seed Drill 4, 5', amount: 90000, status: 'VERIFIED', updatedAt: daysAgo(4) },
  { id: 3, scheme: 'CRM (crop residue) scheme', machine: 'Happy seeder (planned)', amount: 120000, status: 'APPLIED', updatedAt: daysAgo(1) },
]
const paid = new Set<Id>()
const settings: Settings = {
  season: 'KHARIF',
  rates: {
    KHARIF: { TRACTOR_ROTAVATOR: STANDARD_RATES.TRACTOR_ROTAVATOR.rate, TRACTOR: STANDARD_RATES.TRACTOR.rate, SEED_DRILL: STANDARD_RATES.SEED_DRILL.rate, HARVESTER: STANDARD_RATES.HARVESTER.rate, STRAW_REAPER: STANDARD_RATES.STRAW_REAPER.rate },
    RABI: { TRACTOR_ROTAVATOR: 1100, TRACTOR: 900, SEED_DRILL: 1000, HARVESTER: 2200, STRAW_REAPER: 1000 },
  },
  toolRate: 300, deposit: TOOL_DEPOSIT, rainThreshold: RAIN_THRESHOLD_MM,
  bigha: mock.districts.map((d) => ({ districtId: d.id, name: d.name, acresPerBigha: d.bighaToAcre })),
  smsPhone: '9000000002',
}

const villageDistrict = (villageName?: string) => mock.villages.find((v) => v.name === villageName)?.districtId

/** One cell of the demand heatmap: one machine type on one day. */
export interface DemandCell { date: string; type: MachineType; hours: number; capacity: number; bookings: number; waitingRain: number }

const HOURS_PER_DAY = 10
const DEMAND_TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']

/** Booked hours vs what the fleet can do, per type per day. Rain-waiting bookings count on the first day. */
function demandFrom(bookings: Booking[], machines: Machine[], days: number): DemandCell[] {
  const cells: DemandCell[] = []
  for (let i = 0; i < days; i++) {
    const date = format(addDays(new Date(), i), 'yyyy-MM-dd')
    for (const type of DEMAND_TYPES) {
      const capacity = machines.filter((m) => m.type === type && m.status !== 'BROKEN').length * HOURS_PER_DAY
      const day = bookings.filter((b) => b.machineType === type && b.status !== 'CANCELLED' && b.start && format(new Date(b.start), 'yyyy-MM-dd') === date)
      const waiting = i === 0 ? bookings.filter((b) => b.machineType === type && b.status === 'WAITING_RAIN') : []
      const hours = [...day, ...waiting].reduce((s, b) => s + workHours(b.machineType, b.unit, b.estQty), 0)
      cells.push({ date, type, hours: Math.round(hours * 10) / 10, capacity, bookings: day.length, waitingRain: waiting.length })
    }
  }
  return cells
}

// Demo season: a sowing rush for seed drills and rotavators in week 2, a smaller harvest run in week 4.
function mockSeason(days: number): Booking[] {
  const out: Booking[] = []
  let seed = 7
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  const shape: Record<MachineType, (d: number) => number> = {
    TRACTOR_ROTAVATOR: (d) => 38 + 46 * Math.exp(-((d - 8) ** 2) / 14),
    TRACTOR: (d) => 14 + 10 * Math.exp(-((d - 10) ** 2) / 20),
    SEED_DRILL: (d) => 12 + 44 * Math.exp(-((d - 10) ** 2) / 8),
    HARVESTER: (d) => 3 + 10 * Math.exp(-((d - 22) ** 2) / 10),
    STRAW_REAPER: (d) => 2 + 19 * Math.exp(-((d - 24) ** 2) / 6),
  }
  for (let d = 1; d < days; d++) {
    if (addDays(new Date(), d).getDay() === 0) continue // little work on Sundays
    for (const type of DEMAND_TYPES) {
      let hours = shape[type](d) * (0.8 + rnd() * 0.4)
      while (hours > 0.5) {
        const qty = Math.min(hours, 2 + Math.round(rnd() * 3))
        out.push({ id: -out.length - 1, token: 0, machineType: type, unit: 'HOUR', estQty: qty, start: addDays(new Date(), d).toISOString(), status: 'CONFIRMED' } as Booking)
        hours -= qty
      }
    }
  }
  return out
}

export const extra = {
  /** Season demand heatmap for the owner. Real API: built from GET /bookings?from&to plus /machines. */
  demand: async (days = 28): Promise<DemandCell[]> => {
    if (live('bookings')) {
      const from = format(new Date(), 'yyyy-MM-dd')
      const to = format(addDays(new Date(), days), 'yyyy-MM-dd')
      const [b, m] = await Promise.all([get<Paged<Booking>>('/bookings', { from, to, pageSize: 1000 }), get<Machine[]>('/machines')])
      return demandFrom(b.items.map(fromApiBooking), m, days)
    }
    return wait(demandFrom([...mock.bookings, ...mockSeason(days)], mock.machines, days))
  },
  rain: {
    log: (): Promise<RainLog[]> =>
      !live('bookings')
        ? wait([...rainLog].sort((a, b) => b.at.localeCompare(a.at)))
        : get<{ id: Id; districtId: Id; mm: number; date: string; createdAt: string }[]>('/rain/log').then((r) => r.map((x) => ({ id: x.id, districtId: x.districtId, mm: x.mm, at: x.createdAt, by: '' }))),
    waiting: (): Promise<{ districtId: Id; count: number }[]> => {
      if (live('bookings')) return get('/rain/waiting')
      return wait(mock.districts.map((d) => ({ districtId: d.id, count: mock.bookings.filter((b) => b.status === 'WAITING_RAIN' && villageDistrict(b.villageName) === d.id).length })))
    },
    /** Adds rain. If the district crosses the threshold, its waiting bookings are confirmed and farmers get an SMS. */
    record: (districtId: Id, mm: number): Promise<{ total: number; crossed: boolean; confirmed: number[] }> => {
      if (live('bookings')) return post('/rain', { districtId, mm })
      const r = mock.rain.find((x) => x.districtId === districtId)!
      const before = r.mm
      r.mm += mm
      rainLog.push({ id: Date.now(), districtId, mm, at: new Date().toISOString(), by: 'Athul V' })
      const crossed = before < settings.rainThreshold && r.mm >= settings.rainThreshold
      const confirmed: number[] = []
      if (r.mm >= settings.rainThreshold) {
        let start = new Date(); start.setDate(start.getDate() + 1); start.setHours(6, 0, 0, 0)
        for (const b of mock.bookings.filter((x) => x.status === 'WAITING_RAIN' && villageDistrict(x.villageName) === districtId)) {
          b.status = 'CONFIRMED'
          b.start = start.toISOString()
          b.end = new Date(start.getTime() + b.estQty * 0.75 * 3600_000).toISOString()
          start = new Date(new Date(b.end).getTime() + 30 * 60_000)
          confirmed.push(b.token)
          const f = mock.farmers.find((x) => x.id === b.farmerId)!
          messages.unshift({ id: Date.now() + Number(b.id), at: new Date().toISOString(), farmerName: f.name, phone: f.phone, event: 'RAIN_CONFIRMED', channel: 'SMS', status: 'SENT', text: bookingMessage({ lang: f.language, name: f.name, type: b.machineType, village: b.villageName, token: b.token, start: b.start }) })
        }
      }
      return wait({ total: r.mm, crossed, confirmed }, 400)
    },
  },

  dashboard: {
    owner: (period: DashPeriod = 'season') => {
      // Busiest 12 machines only, so the chart stays readable; all of them for sharing
      if (live('money'))
        return get<OwnerDash>(`/dashboard/owner?period=${period}`).then((d) => {
          const sorted = [...d.machines].sort((x, y) => y.pct - x.pct)
          return { ...d, allMachines: sorted, machines: sorted.slice(0, 12) }
        })
      const days = Array.from({ length: 14 }, (_, i) => {
        const d = addDays(new Date(), i - 13)
        const wave = Math.round(18000 + 9000 * Math.sin(i / 2) + i * 900)
        return { day: format(d, 'd MMM'), revenue: wave, bookings: Math.round(wave / 1700) }
      })
      const byType: { type: MachineType; revenue: number }[] = [
        { type: 'TRACTOR_ROTAVATOR', revenue: 214000 }, { type: 'SEED_DRILL', revenue: 128700 }, { type: 'HARVESTER', revenue: 96000 }, { type: 'STRAW_REAPER', revenue: 31500 },
      ]
      const utilisation = mock.machines.filter((m) => m.engineHours > 0 || m.type !== 'TRACTOR_ROTAVATOR').slice(0, 17).map((m, i) => ({ name: m.name.replace('Tractor ', 'T').replace('Seed Drill ', 'SD').replace('Harvester ', 'H').replace('Straw Reaper ', 'SR'), pct: m.status === 'BROKEN' ? 12 : [86, 78, 92, 81, 64, 70, 58, 49, 74, 69, 61, 55, 40, 12, 88, 35, 28][i] ?? 50 }))
      const lostRequests = mock.requests.filter((r) => r.lostDemand).length
      const lostDemand = { farmers: 14 + lostRequests, type: 'SEED_DRILL' as MachineType, acres: 58 + lostRequests * 4, amount: (58 + lostRequests * 4) * 900, paybackDays: 34 }
      const ledgerOut = mock.farmers.reduce((s, f) => s + mock.ledger.filter((e) => e.farmerId === f.id).reduce((a, e) => a + e.amount, 0), 0)
      const scale = period === 'today' ? 1 / 30 : period === 'week' ? 7 / 30 : 4
      const income = Math.round((days.reduce((s, d) => s + d.revenue, 0) + 140000) * scale)
      const cost = Math.round(income * 0.38)
      const owedByVillage = new Map<string, number>()
      for (const f of mock.farmers) {
        const owed = mock.ledger.filter((e) => e.farmerId === f.id).reduce((a, e) => a + e.amount, 0)
        const v = mock.villages.find((x) => x.id === f.villageId)?.name ?? '—'
        if (owed > 0) owedByVillage.set(v, (owedByVillage.get(v) ?? 0) + owed)
      }
      return wait<OwnerDash>({
        period, income, cost, profit: income - cost,
        split: { cash: Math.round(income * 0.45), upi: Math.round(income * 0.35), credit: income - Math.round(income * 0.45) - Math.round(income * 0.35) },
        duesByVillage: [...owedByVillage].map(([villageName, amount]) => ({ villageName, amount })).sort((a, b) => b.amount - a.amount),
        allMachines: [...utilisation].sort((a, b) => b.pct - a.pct),
        revenueMonth: days.reduce((s, d) => s + d.revenue, 0) + 140000,
        outstanding: ledgerOut,
        utilisation: Math.round(utilisation.reduce((s, u) => s + u.pct, 0) / utilisation.length),
        emiThisMonth: loans.reduce((s, l) => s + l.emi, 0),
        days, byType, machines: utilisation, lostDemand,
        topDebtors: mock.farmers.map((f) => ({ name: f.name, amount: mock.ledger.filter((e) => e.farmerId === f.id).reduce((a, e) => a + e.amount, 0) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 4),
      })
    },
  },

  finance: {
    loans: (): Promise<Loan[]> => (!live('money') ? wait(loans) : get<ApiLoan[]>('/finance/loans').then((r) => r.map(fromApiLoan))),
    subsidies: (): Promise<Subsidy[]> => (!live('money') ? wait(subsidies) : get<ApiSubsidy[]>('/finance/subsidies').then((r) => r.map(fromApiSubsidy))),
    payEmi: (id: Id): Promise<Loan> => {
      // The loan id is the machine id: one loan per machine
      if (live('money')) return post<ApiLoan>(`/finance/loans/${id}/pay`).then(fromApiLoan)
      const l = loans.find((x) => x.id === id)!
      l.paidMonths = Math.min(l.months, l.paidMonths + 1)
      l.nextDue = addDays(new Date(l.nextDue), 30).toISOString()
      return wait(l)
    },
  },

  payroll: {
    week: (): Promise<PayRow[]> => {
      if (live('money')) return get<(Omit<PayRow, 'rate'> & { hourlyPay: number })[]>('/payroll/week').then((r) => r.map(({ hourlyPay, ...x }) => ({ ...x, rate: hourlyPay })))
      const hours = [50, 46.5, 52, 44, 39.5]
      return wait(mock.operators.map((o, i) => ({ operatorId: o.id, name: o.name, hours: hours[i], stuckMinutes: [45, 0, 120, 30, 0][i], rate: 120, amount: Math.round(hours[i] * 120), paid: paid.has(o.id) })))
    },
    pay: (operatorId: Id): Promise<void> => { if (live('money')) return post(`/payroll/${operatorId}/pay`); paid.add(operatorId); return wait(undefined) },
  },

  messages: {
    list: (): Promise<SentMessage[]> => (!live('money') ? wait(messages) : get<Paged<ApiMessage>>('/messages', { limit: 200 }).then((r) => r.items.map(fromApiMessage))),
    resend: (id: Id): Promise<SentMessage> => {
      if (live('money')) return post<ApiMessage>(`/messages/${id}/resend`).then(fromApiMessage)
      const m = messages.find((x) => x.id === id)!
      m.status = 'SENT'
      return wait(m)
    },
  },

  settings: {
    get: (): Promise<Settings> => (!live('money') ? wait(settings) : get<ApiSettings>('/settings').then(fromApiSettings)),
    save: (s: Settings): Promise<Settings> => {
      // Only rates and bigha can be saved; season, tool rate, deposit and rain threshold are fixed on the server.
      if (live('money')) return post<ApiSettings>('/settings', { rates: s.rates, bigha: s.bigha.map((b) => ({ districtId: b.districtId, bighaToAcre: b.acresPerBigha })) }).then(fromApiSettings)
      Object.assign(settings, structuredClone(s))
      for (const b of s.bigha) { const d = mock.districts.find((x) => x.id === b.districtId); if (d) d.bighaToAcre = b.acresPerBigha }
      return wait(settings)
    },
  },

  optimise: {
    /** Re-orders one machine's jobs for the day to cut driving; keeps the same time slots. */
    apply: (orderedIds: Id[]): Promise<void> => {
      if (!USE_MOCK) return post('/schedule/reorder', { orderedIds })
      const jobs = orderedIds.map((id) => mock.bookings.find((b) => b.id === id)!)
      const slots = [...jobs].sort((a, b) => a.start!.localeCompare(b.start!)).map((b) => b.start!)
      let prevEnd: number | null = null
      jobs.forEach((b, i) => {
        const len = new Date(b.end!).getTime() - new Date(b.start!).getTime()
        const s = Math.max(new Date(slots[i]).getTime(), prevEnd ? prevEnd + 30 * 60_000 : 0)
        b.start = new Date(s).toISOString()
        b.end = new Date(s + len).toISOString()
        prevEnd = s + len
      })
      return wait(undefined)
    },
  },

  /** Farmer's own page from the SMS link. No login. */
  passbook: (token: string) => {
    // Demo tokens look like f5. Any other token is a real farmer's, also while the staff screens run on demo data.
    if (live('money') || !/^f\d+$/.test(token)) return get<ApiPassbook>(`/public/passbook/${token}`).then(fromApiPassbook)
    const id = Number(token.replace('f', ''))
    const f = mock.farmers.find((x) => x.id === id)
    if (!f) return Promise.reject({ error: 'Passbook not found' })
    const jobs = mock.bookings.filter((b) => b.farmerId === id)
    const fields = mock.fields.filter((x) => x.farmerId === id)
    const balance = mock.ledger.filter((e) => e.farmerId === id).reduce((a, e) => a + e.amount, 0)
    // farmers who used the straw reaper (or demo farmer 5) get the no-stubble-burning certificate
    const stubbleFree = jobs.some((j) => j.machineType === 'STRAW_REAPER' && j.status === 'DONE') || id === 5
    return wait<Passbook>({
      farmer: { ...f, villageName: mock.villages.find((v) => v.id === f.villageId)?.name },
      acres: fields.reduce((s, x) => s + x.acres, 0),
      jobs: jobs.map((j) => ({ token: j.token, type: j.machineType, status: j.status, start: j.start ?? null, amount: Math.round((j.actualQty ?? j.estQty) * j.rate) })),
      balance, billToken: `b${id}`,
      certificate: stubbleFree ? { number: `DHR-NS-2026-${String(id).padStart(4, '0')}`, acres: fields.reduce((s, x) => s + x.acres, 0) || 5, date: daysAgo(3) } : null,
    })
  },
}

export type DashPeriod = 'today' | 'week' | 'season'
export interface DashMachine { machineId?: Id; name: string; pct: number; income?: number; cost?: number }
export interface OwnerDash {
  period: DashPeriod
  /** For the chosen period */
  income: number
  cost: number
  profit: number
  split: { cash: number; upi: number; credit: number }
  duesByVillage: { villageId?: Id; villageName: string; amount: number }[]
  /** Every machine, for the share summary; `machines` is the busiest 12 for the chart */
  allMachines: DashMachine[]
  revenueMonth: number
  outstanding: number
  utilisation: number
  emiThisMonth: number
  days: { day: string; revenue: number; bookings: number }[]
  byType: { type: MachineType; revenue: number }[]
  machines: DashMachine[]
  /** acres only in demo data; paybackDays is null when the machine has no purchase price */
  lostDemand: { farmers: number; type: MachineType; acres?: number; amount: number; paybackDays: number | null }
  topDebtors: { name: string; amount: number }[]
}

export interface Passbook {
  farmer: import('@/types').Farmer & { villageName?: string }
  acres: number
  jobs: { token: number; type: MachineType; status: import('@/types').BookingStatus; start: string | null; amount: number }[]
  balance: number
  billToken: string
  certificate: { number: string; acres: number; date: string } | null
}

// ---------- Live answers (API.md, Gautham's sections) ----------

interface ApiLoan { machineId: Id; machineName: string; lender: string | null; principal: number | null; emi: number; months: number; paidMonths: number; nextDue: string | null }
const fromApiLoan = (l: ApiLoan): Loan => ({ id: l.machineId, machine: l.machineName, lender: l.lender ?? '—', principal: l.principal ?? l.emi * l.months, emi: l.emi, months: l.months, paidMonths: l.paidMonths, nextDue: l.nextDue ?? new Date().toISOString() })

interface ApiSubsidy { id: Id; machineName: string; scheme: string | null; amount: number; status: 'APPLIED' | 'APPROVED' | 'RECEIVED'; appliedAt: string; approvedAt: string | null; receivedAt: string | null }
const fromApiSubsidy = (x: ApiSubsidy): Subsidy => ({
  id: x.id, machine: x.machineName, scheme: x.scheme ?? 'SMAM', amount: x.amount,
  status: x.status === 'APPROVED' ? 'SANCTIONED' : x.status,
  updatedAt: x.receivedAt ?? x.approvedAt ?? x.appliedAt,
})

interface ApiMessage { id: Id; createdAt: string; farmerName: string | null; phone: string; event: string; channel: 'SMS' | 'WHATSAPP'; status: SentMessage['status']; textHi: string; textEn: string }
const fromApiMessage = (m: ApiMessage): SentMessage => ({ id: m.id, at: m.createdAt, farmerName: m.farmerName ?? m.phone, phone: m.phone, event: m.event, channel: m.channel, status: m.status, text: m.textHi || m.textEn })

interface ApiSettings { season: Settings['season']; rates: Settings['rates']; toolRate: number; deposit: number; rainThreshold: number; bigha: { districtId: Id; name: string; bighaToAcre: number }[] }
const fromApiSettings = (x: ApiSettings): Settings => ({ ...x, bigha: x.bigha.map((b) => ({ districtId: b.districtId, name: b.name, acresPerBigha: Number(b.bighaToAcre) })), smsPhone: '' })

interface ApiPassbook {
  farmer: { name: string; phone: string; villageName: string; language: 'hi' | 'en' }
  acres: number
  jobs: { token: number; machineType: MachineType; status: import('@/types').BookingStatus; start: string | null; amount: number }[]
  balance: number
  billToken: string
  certificate: Passbook['certificate']
}
const fromApiPassbook = (p: ApiPassbook): Passbook => ({
  farmer: { id: p.billToken, villageId: '', reliabilityScore: 60, ...p.farmer },
  acres: Number(p.acres),
  jobs: p.jobs.map((j) => ({ token: j.token, type: j.machineType, status: j.status, start: j.start, amount: j.amount })),
  balance: p.balance, billToken: p.billToken, certificate: p.certificate,
})
