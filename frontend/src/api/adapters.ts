// Turns the back-office answers (khata, tools, parts, breakdowns, diesel, money screens) into the shapes the screens use.
// Shapes follow API.md (Gautham's sections) and its "Changes from frontend/API_CONTRACT.md" table.
import type { BreakdownReport, DieselFill, FarmerBill, LedgerEntry, LedgerKind, Machine, MachineType, Part, PayMethod, ReturnResult, ServiceRecord, SmallTool, ToolRental } from '@/types'

// ---------- Khata and bills ----------

export interface ApiLedgerEntry {
  id: string; farmerId: string; kind: LedgerKind; amount: number; signedAmount: number; method: PayMethod | null
  note: string | null; createdAt: string; bookingToken?: number | null; photos?: string[]; running: number
}
export interface ApiBill { farmer: FarmerBill['farmer']; entries: ApiLedgerEntry[]; balance: number; billToken: string; upiId: string }

const KIND_TEXT: Record<LedgerKind, string> = { CHARGE: 'Charge', PAYMENT: 'Paid', DEPOSIT: 'Deposit', REFUND: 'Deposit refund', DAMAGE: 'Damage', LATE_FEE: 'Late fee' }

/** Deposit, refund and damage rows only move the ₹1,000 tool deposit (signedAmount 0), so the bill leaves them out. */
export const fromApiBill = (b: ApiBill): FarmerBill => ({
  farmer: b.farmer,
  balance: b.balance,
  billToken: b.billToken,
  upiId: b.upiId,
  entries: b.entries.filter((e) => e.signedAmount !== 0).map((e) => ({
    id: e.id, farmerId: e.farmerId, date: e.createdAt, kind: e.kind, text: e.note || KIND_TEXT[e.kind], amount: e.signedAmount,
    method: e.method ?? undefined, bookingToken: e.bookingToken ?? undefined, photos: e.photos?.length ? e.photos : undefined, running: e.running,
  })),
})
export type { LedgerEntry }

// ---------- Tools ----------

const TOOL_TYPE: Record<string, string> = { SPRAYER: 'Sprayer', PUMP: 'Pump' }
export const toolName = (code: string, type?: string) => (type ? `${TOOL_TYPE[type] ?? type} ${code}` : code)

export interface ApiTools {
  tools: { id: string; code: string; type: string; status: SmallTool['status'] }[]
  rentals: { id: string; toolId: string; toolCode: string; farmerId: string; farmerName: string; farmerPhone: string; outAt: string; dueAt: string; deposit: number }[]
}
export function fromApiTools(r: ApiTools): { tools: SmallTool[]; rentals: ToolRental[] } {
  const type = new Map(r.tools.map((t) => [t.id, t.type]))
  return {
    tools: r.tools.map((t) => ({ id: t.id, name: toolName(t.code, t.type), status: t.status })),
    rentals: r.rentals.map((x) => ({ id: x.id, toolId: x.toolId, farmerId: x.farmerId, outAt: x.outAt, dueAt: x.dueAt, deposit: x.deposit, toolName: toolName(x.toolCode, type.get(x.toolId)), farmerName: x.farmerName, farmerPhone: x.farmerPhone })),
  }
}
export const fromApiReturn = (r: { days: number; lateDays: number; rent: number; lateFee: number; damage: number; refund: number; extraDamage: number }): ReturnResult => ({ ...r, rentDays: r.days })

// ---------- Parts, breakdowns, service, diesel ----------

export interface ApiPart { id: string; name: string; machineType: MachineType | null; stock: number; minStock: number }
export const fromApiPart = (p: ApiPart): Part => ({ id: p.id, name: p.name, forType: p.machineType ?? 'ANY', qty: p.stock, minQty: p.minStock })

export interface ApiBreakdown {
  id: string; machineId: string; machineName: string; machineStatus: Machine['status']; partId: string | null; partName: string | null
  description: string; reportedByName: string; at: string; status: 'OPEN' | 'FIXED'; fixedAt: string | null; affectedTokens: number[]
  photoUrl?: string | null
}
/** The API has no FIXING status: an open breakdown whose machine is in SERVICE is being fixed. */
/** Backend photo paths (/uploads/x.jpg) work through the Vite proxy; with a full VITE_API_URL they need its host. */
export const mediaUrl = (url?: string | null) => {
  if (!url || !url.startsWith('/uploads')) return url ?? null
  const api = import.meta.env.VITE_API_URL as string | undefined
  return api && /^https?:/.test(api) ? new URL(url, api).toString() : url
}

export const fromApiBreakdown = (b: ApiBreakdown): BreakdownReport => ({
  id: b.id, machineId: b.machineId, partId: b.partId, note: b.description, reportedBy: b.reportedByName, at: b.at,
  status: b.status === 'FIXED' ? 'FIXED' : b.machineStatus === 'SERVICE' ? 'FIXING' : 'OPEN',
  fixedAt: b.fixedAt, affectedTokens: b.affectedTokens ?? [], machineName: b.machineName, partName: b.partName ?? undefined, photoUrl: mediaUrl(b.photoUrl),
})

export interface ApiService { id: string; machineId: string; date: string; atHours: number; notes: string | null; parts: { name: string; qty: number }[] }
export const fromApiService = (s: ApiService): ServiceRecord => ({
  id: s.id, machineId: s.machineId, at: s.date, atHours: Number(s.atHours), by: '',
  note: [s.notes?.replace(/\.$/, ''), ...s.parts.map((p) => `${p.name} × ${p.qty}`)].filter(Boolean).join(', ') || 'Service',
})

export interface ApiDiesel { id: string; machineId: string; machineName: string; operatorName: string | null; at: string; litres: number; amount: number; hoursWorked: number; expectedLitres: number; flagged: boolean }
export const fromApiDiesel = (d: ApiDiesel): DieselFill => ({ ...d, litres: Number(d.litres), operatorName: d.operatorName ?? '—' })
