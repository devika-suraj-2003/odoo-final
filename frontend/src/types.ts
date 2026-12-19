// Mirrors the shared table list in the briefing PDFs.
// When Athul pushes schema.prisma at hour 1, update names here to match it exactly.

export type Role = 'OWNER' | 'MANAGER' | 'OPERATOR' | 'MECHANIC'
export type MachineType = 'TRACTOR_ROTAVATOR' | 'SEED_DRILL' | 'HARVESTER' | 'STRAW_REAPER'
export type MachineStatus = 'AVAILABLE' | 'BUSY' | 'BROKEN' | 'SERVICE'
export type BookingStatus = 'REQUESTED' | 'WAITING_RAIN' | 'CONFIRMED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'
export type RequestSource = 'CALL' | 'MISSED_CALL' | 'WHATSAPP_VOICE' | 'WALK_IN' | 'SARPANCH' | 'WEB'
export type RequestStatus = 'NEW' | 'CALLED_BACK' | 'BOOKED' | 'CLOSED'
export type Unit = 'HOUR' | 'ACRE' | 'DAY'
export type Crop = 'SOYBEAN' | 'WHEAT' | 'OTHER'

export interface User {
  id: number
  name: string
  phone: string
  role: Role
  hourlyPay?: number
}

export interface District {
  id: number
  name: string
  /** acres per bigha in this district */
  bighaToAcre: number
}

export interface Village {
  id: number
  name: string
  districtId: number
  lat?: number
  lng?: number
}

export interface Farmer {
  id: number
  name: string
  phone: string
  villageId: number
  groupId?: number | null
  language: 'hi' | 'en'
  reliabilityScore: number
  passbookToken?: string
  /** computed by the API for lists */
  balance?: number
  villageName?: string
}

export interface Field {
  id: number
  farmerId: number
  name: string
  villageId: number
  districtId: number
  acres: number
  enteredValue: number
  enteredUnit: 'BIGHA' | 'ACRE'
  crop: Crop
}

export interface FarmerGroup {
  id: number
  name: string
  leaderFarmerId: number
  memberIds: number[]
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
  SEED_DRILL: { rate: 900, unit: 'ACRE' },
  HARVESTER: { rate: 2000, unit: 'ACRE' },
  STRAW_REAPER: { rate: 900, unit: 'ACRE' },
}

export interface Machine {
  id: number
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
  id: number
  token: number
  farmerId: number
  fieldId: number
  groupId?: number | null
  crop: Crop
  machineType: MachineType
  machineId?: number | null
  tractorId?: number | null
  operatorId?: number | null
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
  stuck?: { minutes: number; reason: string; at: string }[]
  /** joined by the API for lists */
  farmerName?: string
  villageName?: string
  machineName?: string
  operatorName?: string
  farmerPhone?: string
  fieldName?: string
  fieldAcres?: number
}

export interface Request {
  id: number
  source: RequestSource
  phone: string
  farmerId?: number | null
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
  districtId: number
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
  id: number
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
  id: number
  farmerId: number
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
  id: number
  name: string
  status: 'IN_STORE' | 'OUT' | 'DAMAGED'
}

export interface ToolRental {
  id: number
  toolId: number
  farmerId: number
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
  id: number
  machineId: number
  partId?: number | null
  note: string
  reportedBy: string
  at: string
  status: 'OPEN' | 'FIXING' | 'FIXED'
  fixedAt?: string | null
  affectedTokens: number[]
  machineName?: string
  partName?: string
}

export interface DieselFill {
  id: number
  machineId: number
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
  id: number
  machineId: number
  at: string
  atHours: number
  note: string
  by: string
}
