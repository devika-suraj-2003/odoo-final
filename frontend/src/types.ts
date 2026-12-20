// Mirrors the shared table list in the briefing PDFs.
// When Athul pushes schema.prisma at hour 1, update names here to match it exactly.

/** Ids are strings (cuid) from the real API, numbers in the demo data */
export type Id = string | number

export type Role = 'OWNER' | 'MANAGER' | 'OPERATOR' | 'MECHANIC'
export type MachineType = 'TRACTOR_ROTAVATOR' | 'TRACTOR' | 'SEED_DRILL' | 'HARVESTER' | 'STRAW_REAPER'
export type MachineStatus = 'AVAILABLE' | 'BUSY' | 'BROKEN' | 'SERVICE'
export type BookingStatus = 'REQUESTED' | 'WAITING_RAIN' | 'CONFIRMED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type RequestSource = 'CALL' | 'MISSED_CALL' | 'WHATSAPP_VOICE' | 'WALK_IN' | 'SARPANCH' | 'WEB'
export type RequestStatus = 'NEW' | 'CALLED_BACK' | 'BOOKED' | 'CLOSED'
export type Unit = 'HOUR' | 'ACRE' | 'DAY'
export type Crop = 'SOYBEAN' | 'WHEAT' | 'OTHER'

export interface User {
  id: Id
  name: string
  phone: string
  role: Role
  hourlyPay?: number
}

export interface District {
  id: Id
  name: string
  /** acres per bigha in this district */
  bighaToAcre: number
}

export interface Village {
  id: Id
  name: string
  districtId: Id
  lat?: number
  lng?: number
}

export interface Farmer {
  id: Id
  name: string
  phone: string
  villageId: Id
  groupId?: Id | null
  language: 'hi' | 'en'
  reliabilityScore: number
  passbookToken?: string
  /** computed by the API for lists */
  balance?: number
  villageName?: string
}

export interface Field {
  id: Id
  farmerId: Id
  name: string
  villageId: Id
  districtId: Id
  acres: number
  enteredValue: number
  enteredUnit: 'BIGHA' | 'ACRE'
  crop: Crop
}

export interface FarmerGroup {
  id: Id
  name: string
  leaderFarmerId: Id
  memberIds: Id[]
  /** agreed rate per machine type, rupees per unit */
  rates: Partial<Record<MachineType, number>>
}

export interface FarmerDetail extends Farmer {
  fields: Field[]
  bookings: Booking[]
  group?: FarmerGroup | null
}

export const STANDARD_RATES: Record<MachineType, { rate: number; unit: Unit }> = {
  TRACTOR_ROTAVATOR: { rate: 1000, unit: 'HOUR' },
  TRACTOR: { rate: 800, unit: 'HOUR' },
  SEED_DRILL: { rate: 900, unit: 'ACRE' },
  HARVESTER: { rate: 2000, unit: 'ACRE' },
  STRAW_REAPER: { rate: 900, unit: 'ACRE' },
}

/** Booked by the hour: the tractor, with or without the rotavator. */
export const isHourly = (type: MachineType) => type === 'TRACTOR_ROTAVATOR' || type === 'TRACTOR'
/** The machines a booking type runs on: tractor-only bookings take one of the tractors. */
export const fleetType = (type: MachineType): MachineType => (type === 'TRACTOR' ? 'TRACTOR_ROTAVATOR' : type)

export interface Machine {
  id: Id
  name: string
  type: MachineType
  regNo?: string
  engineHours: number
  serviceIntervalHours: number
  lastServiceAtHours: number
  expectedLitresPerHour?: number
  status: MachineStatus
}

export interface Booking {
  id: Id
  token: number
  farmerId: Id
  fieldId: Id
  groupId?: Id | null
  crop: Crop
  machineType: MachineType
  machineId?: Id | null
  tractorId?: Id | null
  operatorId?: Id | null
  start?: string | null
  end?: string | null
  travelMinutesBefore?: number
  unit: Unit
  rate: number
  estQty: number
  status: BookingStatus
  priceOverrideReason?: string | null
  /** operator proof trail */
  startedAt?: string | null
  finishedAt?: string | null
  startPhoto?: string | null
  endPhoto?: string | null
  actualQty?: number | null
  confirmedBy?: 'OTP' | 'ON_SCREEN' | null
  /** engine-hour meter at start and end of the job */
  meterStart?: number | null
  meterEnd?: number | null
  stuck?: { minutes: number; reason: string; at: string }[]
  /** joined by the API for lists */
  farmerName?: string
  villageId?: Id
  villageName?: string
  machineName?: string
  operatorName?: string
  farmerPhone?: string
  fieldName?: string
  fieldAcres?: number
  /** Farmer app only: 1 is next; null when not waiting */
  tokenPosition?: number | null
}

export interface Request {
  id: Id
  source: RequestSource
  phone: string
  /** Only missed calls get one. */
  token?: number | null
  farmerId?: Id | null
  farmerName?: string
  note?: string
  audioUrl?: string | null
  status: RequestStatus
  createdAt: string
  calledBackAt?: string | null
  closedReason?: string | null
  lostDemand?: boolean
}

export interface RainTotal {
  districtId: Id
  districtName: string
  mm: number
}

export interface Alert {
  id: string
  kind: 'BREAKDOWN' | 'SERVICE_DUE' | 'LOW_STOCK' | 'TOOL_OVERDUE' | 'CALLBACK_LATE'
  text: string
  at: string
}

export interface TodaySummary {
  bookingsToday: number
  machinesOut: number
  toolsOverdue: number
  unpaidThisWeek: number
  jobs: Booking[]
  alerts: Alert[]
}

export interface Paged<T> {
  items: T[]
  total: number
}

export interface ApiError {
  error: string
  details?: Record<string, unknown>
}

export interface Part {
  id: Id
  name: string
  forType: MachineType | 'ANY'
  qty: number
  minQty: number
}

export interface PayWeek {
  hourlyPay: number
  days: { date: string; hours: number }[]
  totalHours: number
  amount: number
  payDay: string
}

export type LedgerKind = 'CHARGE' | 'PAYMENT' | 'DEPOSIT' | 'REFUND' | 'DAMAGE' | 'LATE_FEE'
export type PayMethod = 'CASH' | 'UPI' | 'AFTER_MANDI'

/** One line of a farmer's khata. amount > 0 = farmer owes, amount < 0 = farmer paid. */
export interface LedgerEntry {
  id: Id
  farmerId: Id
  date: string
  kind: LedgerKind
  text: string
  amount: number
  bookingToken?: number
  method?: PayMethod
  /** proof photos for job lines */
  photos?: string[]
}

export interface KhataRow extends Farmer {
  balance: number
  oldestUnpaidDays: number
  lastReminderAt?: string | null
}

export interface FarmerBill {
  farmer: Farmer & { villageName?: string }
  entries: (LedgerEntry & { running: number })[]
  balance: number
  billToken: string
  upiId: string
}

export interface SmallTool {
  id: Id
  name: string
  status: 'IN_STORE' | 'OUT' | 'DAMAGED'
}

export interface ToolRental {
  id: Id
  toolId: Id
  farmerId: Id
  outAt: string
  dueAt: string
  returnedAt?: string | null
  deposit: number
  damage?: number
  damageNote?: string
  /** joined */
  toolName?: string
  farmerName?: string
  farmerPhone?: string
}

export interface ReturnResult {
  rentDays: number
  lateDays: number
  rent: number
  lateFee: number
  damage: number
  refund: number
  extraDamage: number
}

export interface BreakdownReport {
  id: Id
  machineId: Id
  partId?: Id | null
  note: string
  reportedBy: string
  at: string
  status: 'OPEN' | 'FIXING' | 'FIXED'
  fixedAt?: string | null
  affectedTokens: number[]
  machineName?: string
  partName?: string
  photoUrl?: string | null
}

export interface DieselFill {
  id: Id
  machineId: Id
  operatorName: string
  at: string
  litres: number
  amount: number
  hoursWorked: number
  expectedLitres: number
  flagged: boolean
  machineName?: string
}

export interface ServiceRecord {
  id: Id
  machineId: Id
  at: string
  atHours: number
  note: string
  by: string
}
