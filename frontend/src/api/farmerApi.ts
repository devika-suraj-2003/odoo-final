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
}

export interface FarmerField {
  id: string
  name: string
  acres: number
  crop: 'SOYBEAN' | 'WHEAT' | 'OTHER'
  /** The farmer's own crop name when crop is OTHER */
  cropName?: string | null
  villageName: string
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
  village: { id: string; name: string }
  group: { id: string; name: string } | null
  fields: FarmerField[]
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
  quote: (machineType: MachineType, fieldId: string, date: string) => data<Quote>(http.get('/farmer/quote', { params: { machineType, fieldId, date } })),
  book: (machineType: MachineType, fieldId: string, start: string | null) =>
    data<{ bookings: ApiBooking[] }>(http.post('/farmer/bookings', { machineType, fieldId, start })).then((r) => r.bookings.map(fromApiBooking)),
  bookings: (): Promise<Booking[]> => data<ApiBooking[]>(http.get('/farmer/bookings')).then((rows) => rows.map(fromApiBooking)),
  cancel: (id: string) => data<ApiBooking>(http.post(`/farmer/bookings/${id}/cancel`)).then(fromApiBooking),
}

export const farmerLoggedIn = () => Boolean(localStorage.getItem(FARMER_TOKEN_KEY))
export const farmerLogout = () => localStorage.removeItem(FARMER_TOKEN_KEY)
export const saveFarmerSession = (s: FarmerSession) => localStorage.setItem(FARMER_TOKEN_KEY, s.token)
