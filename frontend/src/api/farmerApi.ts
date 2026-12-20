// The farmer app's own API client. It keeps its own token, so a farmer login never mixes with a staff login.
import axios from 'axios'
import type { Booking, MachineType } from '@/types'
import { fromApiBooking } from './api'

const API_URL = import.meta.env.VITE_API_URL || '/api'
export const FARMER_TOKEN_KEY = 'dharti.farmerToken'

const http = axios.create({ baseURL: API_URL })
http.interceptors.request.use((config) => {
  const token = localStorage.getItem(FARMER_TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export interface FarmerSession {
  token: string
  farmer: { id: string; name: string; phone: string }
  hasPassword: boolean
}

/** No real SMS is sent: the code and its Hindi message come back to show on screen. */
export interface FarmerCode {
  sent: boolean
  minutes: number
  demoCode?: string
  textHi?: string
  /** Set when an SMS provider is set up but the SMS failed: the code is shown on screen instead */
  smsError?: string
}

export interface FarmerField {
  id: string
  name: string
  acres: number
  crop: 'SOYBEAN' | 'WHEAT' | 'OTHER'
  /** The farmer's own crop name when crop is OTHER */
  cropName?: string | null
  /** The size as the farmer typed it */
  enteredValue?: number | string
  enteredUnit?: 'ACRE' | 'BIGHA'
  villageId?: string
  villageName: string
}

export interface FieldInput {
  name: string
  value: number
  unit: 'ACRE' | 'BIGHA'
  crop: FarmerField['crop']
  cropName?: string | null
  villageId?: string
  newVillage?: string
}

export interface ProfileInput {
  name?: string
  photo?: string | null
  address?: string | null
  /** The whole 12 digits: the server checks them and keeps only the last 4 */
  aadhaar?: string | null
}

export interface Usage {
  memberSince: string
  machineMinutes: number
  toolMinutes: number
  machines: { bookingId: string; token: number; machineType: MachineType; machineName: string | null; fieldName: string; takenAt: string; returnedAt: string | null; minutes: number; stuckMinutes: number; running: boolean }[]
  tools: { id: string; toolCode: string; toolType: 'SPRAYER' | 'PUMP'; days: number; takenAt: string; dueAt: string; returnedAt: string | null; minutes: number; running: boolean; late: boolean }[]
}

export interface FarmerMe {
  id: string
  name: string
  phone: string
  language: string
  passbookToken: string
  billToken: string
  hasPassword: boolean
  balance: number
  photo: string | null
  address: string | null
  /** Only the last 4 digits are kept */
  aadhaarLast4: string | null
  createdAt: string
  village: { id: string; name: string }
  group: { id: string; name: string } | null
  fields: FarmerField[]
}

/** A start time on one day with a machine and an operator free. */
export interface FreeSlot {
  start: string
  end: string
  machine: { id: string; name: string } | null
  tractor: { id: string; name: string } | null
  operator: { id: string; name: string } | null
}

export interface Quote {
  machineType: MachineType
  fieldId: string
  unit: 'HOUR' | 'ACRE'
  rate: number
  estQty: number
  total: number
  groupRate: boolean
  waitsForRain: boolean
  slot: { start: string; end: string; machine: { name: string } | null; tractor: { name: string } | null; operator: { name: string } | null } | null
  noSlot: string | null
}

type ApiBooking = Parameters<typeof fromApiBooking>[0]

const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data)

export const farmerApi = {
  requestOtp: (phone: string) => data<FarmerCode>(http.post('/farmer/otp', { phone })),
  loginWithOtp: (phone: string, code: string) => data<FarmerSession>(http.post('/farmer/login/otp', { phone, code })),
  loginWithPassword: (phone: string, password: string) => data<FarmerSession>(http.post('/farmer/login', { phone, password })),
  villages: () => data<{ id: string; name: string }[]>(http.get('/farmer/villages')),
  register: (input: { name: string; phone: string; code: string; villageId: string; password: string; acres: number; crop: FarmerField['crop']; cropName?: string }) =>
    data<FarmerSession>(http.post('/farmer/register', input)),
  setPassword: (password: string) => data<{ ok: true }>(http.post('/farmer/password', { password })),
  me: () => data<FarmerMe>(http.get('/farmer/me')),
  updateProfile: (input: ProfileInput) => data<FarmerMe>(http.patch('/farmer/profile', input)),
  addField: (input: FieldInput) => data<FarmerMe>(http.post('/farmer/fields', input)),
  updateField: (id: string, input: FieldInput) => data<FarmerMe>(http.patch(`/farmer/fields/${id}`, input)),
  deleteField: (id: string) => data<FarmerMe>(http.delete(`/farmer/fields/${id}`)),
  usage: () => data<Usage>(http.get('/farmer/usage')),
  quote: (machineType: MachineType, fieldId: string, date: string, time?: string, hours?: number) =>
    data<Quote>(http.get('/farmer/quote', { params: { machineType, fieldId, date, time, hours } })),
  slots: (machineType: MachineType, fieldId: string, date: string, hours?: number) =>
    data<FreeSlot[]>(http.get('/farmer/slots', { params: { machineType, fieldId, date, hours } })),
  book: (machineType: MachineType, fieldId: string, start: string | null, hours?: number) =>
    data<{ bookings: ApiBooking[] }>(http.post('/farmer/bookings', { machineType, fieldId, start, hours, lang: localStorage.getItem('dharti.lang') ?? 'en' })).then((r) => r.bookings.map(fromApiBooking)),
  bookings: (): Promise<Booking[]> => data<ApiBooking[]>(http.get('/farmer/bookings')).then((rows) => rows.map(fromApiBooking)),
  cancel: (id: string) => data<ApiBooking>(http.post(`/farmer/bookings/${id}/cancel`)).then(fromApiBooking),
}

export const farmerLoggedIn = () => Boolean(localStorage.getItem(FARMER_TOKEN_KEY))
export const farmerLogout = () => localStorage.removeItem(FARMER_TOKEN_KEY)
export const saveFarmerSession = (s: FarmerSession) => localStorage.setItem(FARMER_TOKEN_KEY, s.token)
