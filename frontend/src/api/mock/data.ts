// Mock data for hours 0-3 only. Replaced by Devika's seed data through the real API.
import type { BreakdownReport, DieselFill, ServiceRecord, SmallTool, ToolRental, LedgerEntry, Part, Booking, District, Farmer, FarmerGroup, Field, Machine, Request, User, Village, Alert, RainTotal } from '@/types'

export const users: User[] = [
  { id: 1, name: 'Devika Suraj', phone: '9826000001', role: 'OWNER' },
  { id: 2, name: 'Athul V', phone: '9826000002', role: 'MANAGER' },
  { id: 3, name: 'Gautham Krishna', phone: '9826000003', role: 'OPERATOR', hourlyPay: 120 },
  { id: 4, name: 'Dhananjay Krishna', phone: '9826000004', role: 'MECHANIC' },
]

export const districts: District[] = [
  { id: 1, name: 'Indore', bighaToAcre: 0.25 },
  { id: 2, name: 'Dewas', bighaToAcre: 0.33 },
]

export const villages: Village[] = [
  { id: 1, name: 'Sanwer', districtId: 1 },
  { id: 2, name: 'Depalpur', districtId: 1 },
  { id: 3, name: 'Hatod', districtId: 1 },
  { id: 4, name: 'Betma', districtId: 1 },
  { id: 5, name: 'Simrol', districtId: 1 },
  { id: 6, name: 'Sonkatch', districtId: 2 },
  { id: 7, name: 'Hatpipliya', districtId: 2 },
  { id: 8, name: 'Tonk Khurd', districtId: 2 },
]

export const farmers: Farmer[] = [
  { id: 1, name: 'Shivram Patel', phone: '9893011122', villageId: 1, language: 'hi', reliabilityScore: 82, balance: 0 },
  { id: 2, name: 'Kailash Mandloi', phone: '9893011123', villageId: 2, language: 'hi', reliabilityScore: 64, balance: 10800 },
  { id: 3, name: 'Geeta Bai Solanki', phone: '9893011124', villageId: 3, language: 'hi', reliabilityScore: 71, balance: 2700 },
  { id: 4, name: 'Prakash Jat', phone: '9893011125', villageId: 6, groupId: 1, language: 'hi', reliabilityScore: 45, balance: 24000 },
  { id: 5, name: 'Bharat Singh Thakur', phone: '9893011126', villageId: 6, groupId: 1, language: 'hi', reliabilityScore: 90, balance: 0 },
  { id: 6, name: 'Rukmani Devi', phone: '9893011127', villageId: 4, language: 'hi', reliabilityScore: 58, balance: 4500 },
  { id: 7, name: 'Dinesh Choudhary', phone: '9893011128', villageId: 7, language: 'en', reliabilityScore: 77, balance: 1200 },
  { id: 8, name: 'Lakhan Gurjar', phone: '9893011129', villageId: 8, language: 'hi', reliabilityScore: 38, balance: 15600 },
]

const T = (n: number) => `Tractor ${n}`
export const machines: Machine[] = [
  ...Array.from({ length: 8 }, (_, i) => ({
    id: i + 1, name: T(i + 1), type: 'TRACTOR_ROTAVATOR' as const, engineHours: 1200 + i * 90,
    serviceIntervalHours: 250, lastServiceAtHours: 1100 + i * 80, expectedLitresPerHour: 4.5,
    status: (i === 2 ? 'BUSY' : 'AVAILABLE') as Machine['status'],
  })),
  ...Array.from({ length: 5 }, (_, i) => ({
    id: 9 + i, name: `Seed Drill ${i + 1}`, type: 'SEED_DRILL' as const, engineHours: 0,
    serviceIntervalHours: 0, lastServiceAtHours: 0, status: 'AVAILABLE' as const,
  })),
  { id: 14, name: 'Harvester 1', type: 'HARVESTER', engineHours: 2380, serviceIntervalHours: 200, lastServiceAtHours: 2100, expectedLitresPerHour: 12, status: 'BROKEN' },
  { id: 15, name: 'Harvester 2', type: 'HARVESTER', engineHours: 1950, serviceIntervalHours: 200, lastServiceAtHours: 1900, expectedLitresPerHour: 12, status: 'AVAILABLE' },
  { id: 16, name: 'Straw Reaper 1', type: 'STRAW_REAPER', engineHours: 0, serviceIntervalHours: 0, lastServiceAtHours: 0, status: 'AVAILABLE' },
  { id: 17, name: 'Straw Reaper 2', type: 'STRAW_REAPER', engineHours: 0, serviceIntervalHours: 0, lastServiceAtHours: 0, status: 'AVAILABLE' },
]

const today = new Date()
const at = (h: number, m = 0) => {
  const d = new Date(today)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

export const bookings: Booking[] = [
  { id: 1, token: 101, farmerId: 1, fieldId: 1, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 3, operatorId: 3, start: at(6), end: at(9), unit: 'HOUR', rate: 1000, estQty: 3, status: 'IN_PROGRESS', startedAt: at(6, 10), startPhoto: null, farmerName: 'Shivram Patel', villageName: 'Sanwer', machineName: 'Tractor 3', operatorName: 'Gautham Krishna' },
  { id: 2, token: 102, farmerId: 2, fieldId: 2, crop: 'SOYBEAN', machineType: 'SEED_DRILL', machineId: 9, tractorId: 1, operatorId: 5, start: at(9, 30), end: at(12), unit: 'ACRE', rate: 900, estQty: 4, status: 'CONFIRMED', farmerName: 'Kailash Mandloi', villageName: 'Depalpur', machineName: 'Seed Drill 1 + Tractor 1', operatorName: 'Raju Verma' },
  { id: 3, token: 103, farmerId: 3, fieldId: 3, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 2, operatorId: 6, start: at(10), end: at(13), unit: 'HOUR', rate: 1000, estQty: 3, status: 'CONFIRMED', farmerName: 'Geeta Bai Solanki', villageName: 'Hatod', machineName: 'Tractor 2', operatorName: 'Sanjay Malviya' },
  { id: 4, token: 104, farmerId: 6, fieldId: 6, crop: 'SOYBEAN', machineType: 'SEED_DRILL', unit: 'ACRE', rate: 900, estQty: 3, status: 'WAITING_RAIN', farmerName: 'Rukmani Devi', villageName: 'Betma', machineName: '—', operatorName: '—' },
  { id: 6, token: 106, farmerId: 4, fieldId: 4, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 3, operatorId: 3, start: at(10), end: at(12), travelMinutesBefore: 30, unit: 'HOUR', rate: 900, estQty: 2, status: 'CONFIRMED', farmerName: 'Prakash Jat', villageName: 'Sonkatch', machineName: 'Tractor 3', operatorName: 'Gautham Krishna' },
  { id: 7, token: 107, farmerId: 5, fieldId: 5, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 3, operatorId: 3, start: at(13), end: at(16), travelMinutesBefore: 30, unit: 'HOUR', rate: 900, estQty: 3, status: 'CONFIRMED', farmerName: 'Bharat Singh Thakur', villageName: 'Sonkatch', machineName: 'Tractor 3', operatorName: 'Gautham Krishna' },
  { id: 8, token: 108, farmerId: 8, fieldId: 8, crop: 'SOYBEAN', machineType: 'SEED_DRILL', unit: 'ACRE', rate: 900, estQty: 4, status: 'WAITING_RAIN', farmerName: 'Lakhan Gurjar', villageName: 'Tonk Khurd', machineName: '—', operatorName: '—' },
  { id: 9, token: 109, farmerId: 7, fieldId: 7, crop: 'SOYBEAN', machineType: 'SEED_DRILL', unit: 'ACRE', rate: 900, estQty: 3, status: 'WAITING_RAIN', farmerName: 'Dinesh Choudhary', villageName: 'Hatpipliya', machineName: '—', operatorName: '—' },
  { id: 10, token: 110, farmerId: 2, fieldId: 2, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 2, operatorId: 6, start: at(13, 30), end: at(15, 30), travelMinutesBefore: 30, unit: 'HOUR', rate: 1000, estQty: 2, status: 'CONFIRMED', farmerName: 'Kailash Mandloi', villageName: 'Depalpur', machineName: 'Tractor 2', operatorName: 'Sanjay Malviya' },
  { id: 11, token: 111, farmerId: 6, fieldId: 6, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 2, operatorId: 6, start: at(16), end: at(18), travelMinutesBefore: 30, unit: 'HOUR', rate: 1000, estQty: 2, status: 'CONFIRMED', farmerName: 'Rukmani Devi', villageName: 'Betma', machineName: 'Tractor 2', operatorName: 'Sanjay Malviya' },
  { id: 5, token: 98, farmerId: 7, fieldId: 7, crop: 'SOYBEAN', machineType: 'TRACTOR_ROTAVATOR', machineId: 4, operatorId: 7, start: at(5, 30), end: at(7, 30), unit: 'HOUR', rate: 1000, estQty: 2, status: 'DONE', farmerName: 'Dinesh Choudhary', villageName: 'Hatpipliya', machineName: 'Tractor 4', operatorName: 'Arjun Bhil' },
]

export const requests: Request[] = [
  { id: 1, source: 'MISSED_CALL', phone: '9893011130', status: 'NEW', createdAt: new Date(Date.now() - 3 * 3600_000).toISOString() },
  { id: 2, source: 'WHATSAPP_VOICE', phone: '9893011125', farmerId: 4, farmerName: 'Prakash Jat', note: 'Seed drill for 8 bigha soybean', status: 'NEW', createdAt: new Date(Date.now() - 50 * 60_000).toISOString() },
  { id: 3, source: 'SARPANCH', phone: '9893011126', farmerId: 5, farmerName: 'Bharat Singh Thakur', note: '20 families, Sonkatch group', status: 'CALLED_BACK', createdAt: new Date(Date.now() - 5 * 3600_000).toISOString() },
]

export const rain: RainTotal[] = [
  { districtId: 1, districtName: 'Indore', mm: 64 },
  { districtId: 2, districtName: 'Dewas', mm: 81 },
]

export const alerts: Alert[] = [
  { id: 'a1', kind: 'BREAKDOWN', text: 'Harvester 1: belt snapped in Sonkatch. 3 farmers waiting.', at: new Date(Date.now() - 40 * 60_000).toISOString() },
  { id: 'a2', kind: 'SERVICE_DUE', text: 'Harvester 1 is 80 engine hours past service.', at: new Date().toISOString() },
  { id: 'a3', kind: 'LOW_STOCK', text: 'Harvester belt: 0 in store (minimum 2).', at: new Date().toISOString() },
  { id: 'a4', kind: 'CALLBACK_LATE', text: 'Missed call from 98930 11130 not called back for 3 hours.', at: new Date().toISOString() },
]

export const groups: FarmerGroup[] = [
  { id: 1, name: 'Sonkatch Sarpanch Group', leaderFarmerId: 5, memberIds: [4, 5], rates: { TRACTOR_ROTAVATOR: 900, SEED_DRILL: 800 } },
  { id: 2, name: 'Depalpur Kisan Mandal', leaderFarmerId: 2, memberIds: [2], rates: { SEED_DRILL: 850 } },
]

export const fields: Field[] = [
  { id: 1, farmerId: 1, name: 'Nala wala khet', villageId: 1, districtId: 1, acres: 3, enteredValue: 12, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 2, farmerId: 2, name: 'Road side', villageId: 2, districtId: 1, acres: 4, enteredValue: 16, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 3, farmerId: 3, name: 'Ghar ke peeche', villageId: 3, districtId: 1, acres: 2.5, enteredValue: 10, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 4, farmerId: 4, name: 'Bada khet', villageId: 6, districtId: 2, acres: 2.64, enteredValue: 8, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 5, farmerId: 5, name: 'Kuwa wala', villageId: 6, districtId: 2, acres: 5, enteredValue: 5, enteredUnit: 'ACRE', crop: 'WHEAT' },
  { id: 6, farmerId: 6, name: 'Mandir ke paas', villageId: 4, districtId: 1, acres: 3, enteredValue: 12, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 7, farmerId: 7, name: 'Tubewell field', villageId: 7, districtId: 2, acres: 3.3, enteredValue: 10, enteredUnit: 'BIGHA', crop: 'SOYBEAN' },
  { id: 8, farmerId: 8, name: 'Talab ke paar', villageId: 8, districtId: 2, acres: 4, enteredValue: 4, enteredUnit: 'ACRE', crop: 'WHEAT' },
]

/** Operators who drive the machines (Gautham is the demo login). */
export const operators: { id: number; name: string; phone: string }[] = [
  { id: 3, name: 'Gautham Krishna', phone: '9826000003' },
  { id: 5, name: 'Raju Verma', phone: '9826000005' },
  { id: 6, name: 'Sanjay Malviya', phone: '9826000006' },
  { id: 7, name: 'Arjun Bhil', phone: '9826000007' },
  { id: 8, name: 'Mohan Yadav', phone: '9826000008' },
]

export const parts: Part[] = [
  { id: 1, name: 'Rotavator blade', forType: 'TRACTOR_ROTAVATOR', qty: 12, minQty: 6 },
  { id: 2, name: 'Hydraulic hose', forType: 'ANY', qty: 3, minQty: 2 },
  { id: 3, name: 'Harvester belt', forType: 'HARVESTER', qty: 0, minQty: 2 },
  { id: 4, name: 'Clutch plate', forType: 'TRACTOR_ROTAVATOR', qty: 1, minQty: 1 },
  { id: 5, name: 'Tyre tube', forType: 'ANY', qty: 2, minQty: 2 },
  { id: 6, name: 'Seed drill tyne', forType: 'SEED_DRILL', qty: 8, minQty: 4 },
]


const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
let lid = 1
/** Khata seeded so each farmer's lines add up to their balance above. */
export const ledger: LedgerEntry[] = farmers.flatMap((f) => {
  const B = f.balance ?? 0
  const e = (days: number, kind: LedgerEntry['kind'], text: string, amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({ id: lid++, farmerId: f.id, date: daysAgo(days), kind, text, amount, ...extra })
  if (B === 0) return [e(14, 'JOB', 'Rotavator, 3 hours', 3000, { bookingToken: 61 }), e(12, 'PAYMENT', 'Paid', -3000, { method: 'UPI' })]
  if (f.id === 3) return [e(20, 'JOB', 'Rotavator, 2 hours', 2000, { bookingToken: 72 }), e(18, 'PAYMENT', 'Paid', -2000, { method: 'CASH' }), e(9, 'TOOL_RENT', 'Sprayer, 7 days x ₹300', 2100), e(2, 'LATE_FEE', 'Sprayer returned 2 days late', 600)]
  const first = Math.round((B * 0.6) / 100) * 100
  return [
    e(41, 'JOB', 'Seed drill, soybean sowing', first, { bookingToken: 40 + f.id }),
    e(16, 'JOB', 'Rotavator, field prep', B - first + 2000, { bookingToken: 80 + f.id }),
    e(11, 'PAYMENT', 'Part payment', -2000, { method: 'CASH' }),
  ]
})

export const reminders: Record<number, string> = { 2: daysAgo(1) }
export const UPI_ID = 'dharti.agri@upi'

export const tools: SmallTool[] = [
  { id: 1, name: 'Battery sprayer 1', status: 'RENTED' },
  { id: 2, name: 'Battery sprayer 2', status: 'RENTED' },
  { id: 3, name: 'Battery sprayer 3', status: 'IN_STORE' },
  { id: 4, name: 'Hand weeder 1', status: 'RENTED' },
  { id: 5, name: 'Hand weeder 2', status: 'IN_STORE' },
  { id: 6, name: 'Seed treating drum', status: 'RENTED' },
  { id: 7, name: 'Water pump 3HP', status: 'IN_STORE' },
  { id: 8, name: 'Chaff cutter', status: 'REPAIR' },
]
export const rentals: ToolRental[] = [
  { id: 1, toolId: 1, farmerId: 2, outAt: daysAgo(6), dueAt: daysAgo(2), deposit: 1000 },
  { id: 2, toolId: 2, farmerId: 8, outAt: daysAgo(9), dueAt: daysAgo(4), deposit: 1000 },
  { id: 3, toolId: 4, farmerId: 1, outAt: daysAgo(1), dueAt: daysAgo(-2), deposit: 1000 },
  { id: 4, toolId: 6, farmerId: 6, outAt: daysAgo(2), dueAt: daysAgo(-1), deposit: 1000 },
]

export const breakdowns: BreakdownReport[] = [
  { id: 1, machineId: 14, partId: 3, note: 'Belt snapped while harvesting in Sonkatch', reportedBy: 'Raju Verma', at: new Date(Date.now() - 40 * 60_000).toISOString(), status: 'OPEN', affectedTokens: [91, 92, 93] },
  { id: 2, machineId: 6, partId: 2, note: 'Hydraulic hose leaking', reportedBy: 'Arjun Bhil', at: daysAgo(3), status: 'FIXED', fixedAt: daysAgo(3), affectedTokens: [] },
]
const fill = (id: number, machineId: number, op: string, days: number, litres: number, hoursWorked: number, lph = 4.5): DieselFill => {
  const expectedLitres = Math.round(hoursWorked * lph)
  return { id, machineId, operatorName: op, at: daysAgo(days), litres, amount: litres * 94, hoursWorked, expectedLitres, flagged: litres > expectedLitres * 1.2 }
}
export const dieselFills: DieselFill[] = [
  fill(1, 3, 'Gautham Krishna', 0.3, 28, 6),
  fill(2, 1, 'Raju Verma', 1, 40, 6),
  fill(3, 2, 'Sanjay Malviya', 1, 30, 7),
  fill(4, 4, 'Arjun Bhil', 2, 25, 5.5),
  fill(5, 15, 'Mohan Yadav', 2, 95, 8, 12),
  fill(6, 3, 'Gautham Krishna', 3, 32, 7),
  fill(7, 5, 'Raju Verma', 4, 52, 7),
]
export const services: ServiceRecord[] = [
  { id: 1, machineId: 14, at: daysAgo(60), atHours: 2100, note: 'Oil, filters, belt check', by: 'Dhananjay Krishna' },
  { id: 2, machineId: 1, at: daysAgo(20), atHours: 1100, note: 'Engine oil and air filter', by: 'Dhananjay Krishna' },
  { id: 3, machineId: 3, at: daysAgo(25), atHours: 1260, note: 'Rotavator blades replaced (6)', by: 'Dhananjay Krishna' },
]
/** Spares to have in store before kharif, per machine of that type. */
export const preseasonNeed: { partId: number; perMachine: number }[] = [
  { partId: 1, perMachine: 6 },
  { partId: 2, perMachine: 1 },
  { partId: 3, perMachine: 2 },
  { partId: 4, perMachine: 1 },
  { partId: 5, perMachine: 0.5 },
  { partId: 6, perMachine: 2 },
]
