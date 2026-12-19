import {
  BarChart3, Grid3x3, CalendarDays, CloudRain, ClipboardList, Fuel, HandCoins, Home, IndianRupee, ListOrdered, MessageSquare,
  PlusCircle, Settings, MapPinned, Tractor, Users, UsersRound, Wrench, Package, Sprout, AlertTriangle, Clock, ListChecks, type LucideIcon,
} from 'lucide-react'
import type { Role } from '@/types'

export interface NavItem {
  to: string
  label: string // i18n key
  icon: LucideIcon
  roles: Role[]
  group: 'overview' | 'operations' | 'money' | 'fleet' | 'admin' | 'field'
}

const OM: Role[] = ['OWNER', 'MANAGER']

/** One list; the sidebar filters it by role. Order = order in the sidebar. */
export const NAV: NavItem[] = [
  { to: '/dashboard', label: 'nav.dashboard', icon: BarChart3, roles: ['OWNER'], group: 'overview' },
  { to: '/demand', label: 'nav.demand', icon: Grid3x3, roles: ['OWNER'], group: 'overview' },
  { to: '/village-map', label: 'nav.villageMap', icon: MapPinned, roles: OM, group: 'overview' },
  { to: '/today', label: 'nav.today', icon: Home, roles: OM, group: 'overview' },
  { to: '/requests', label: 'nav.requests', icon: ClipboardList, roles: OM, group: 'operations' },
  { to: '/bookings/new', label: 'nav.newBooking', icon: PlusCircle, roles: OM, group: 'operations' },
  { to: '/schedule', label: 'nav.schedule', icon: CalendarDays, roles: OM, group: 'operations' },
  { to: '/queue/manage', label: 'nav.queue', icon: ListOrdered, roles: OM, group: 'operations' },
  { to: '/farmers', label: 'nav.farmers', icon: Users, roles: OM, group: 'operations' },
  { to: '/groups', label: 'nav.groups', icon: UsersRound, roles: OM, group: 'operations' },
  { to: '/rain', label: 'nav.rain', icon: CloudRain, roles: OM, group: 'operations' },
  { to: '/tools', label: 'nav.tools', icon: Sprout, roles: OM, group: 'operations' },
  { to: '/khata', label: 'nav.billing', icon: IndianRupee, roles: OM, group: 'money' },
  { to: '/messages', label: 'nav.messages', icon: MessageSquare, roles: OM, group: 'operations' },
  { to: '/machines', label: 'nav.machines', icon: Tractor, roles: [...OM, 'MECHANIC'], group: 'fleet' },
  { to: '/diesel', label: 'nav.diesel', icon: Fuel, roles: OM, group: 'fleet' },
  { to: '/emi', label: 'nav.emi', icon: HandCoins, roles: ['OWNER'], group: 'money' },
  { to: '/payroll', label: 'nav.payroll', icon: Clock, roles: ['OWNER'], group: 'money' },
  { to: '/settings', label: 'nav.settings', icon: Settings, roles: ['OWNER'], group: 'admin' },
  // Operator (phone layout)
  { to: '/op/jobs', label: 'nav.myJobs', icon: Tractor, roles: ['OPERATOR'], group: 'field' },
  { to: '/op/diesel', label: 'nav.dieselFill', icon: Fuel, roles: ['OPERATOR'], group: 'field' },
  { to: '/op/pay', label: 'nav.myPay', icon: IndianRupee, roles: ['OPERATOR'], group: 'field' },
  { to: '/op/breakdown', label: 'nav.breakdown', icon: AlertTriangle, roles: ['OPERATOR'], group: 'field' },
  // Mechanic
  { to: '/mechanic', label: 'nav.serviceBoard', icon: Wrench, roles: ['MECHANIC'], group: 'fleet' },
  { to: '/mechanic/breakdowns', label: 'nav.breakdowns', icon: AlertTriangle, roles: ['MECHANIC'], group: 'fleet' },
  { to: '/parts', label: 'nav.parts', icon: Package, roles: ['OWNER', 'MANAGER', 'MECHANIC'], group: 'fleet' },
  { to: '/parts/preseason', label: 'nav.preseason', icon: ListChecks, roles: ['MECHANIC'], group: 'fleet' },
]
