import { Navigate, Route, Routes } from 'react-router-dom'
import { HOME_BY_ROLE, useAuth } from '@/auth/AuthContext'
import { RequireRole } from '@/auth/RequireRole'
import { AppShell } from '@/layout/AppShell'
import { PhoneShell } from '@/layout/PhoneShell'
import { Login } from './pages/Login'
import { Landing } from '@/pages/Landing'
import { Placeholder } from '@/pages/Placeholder'
import { TodayBoard } from '@/pages/today/TodayBoard'
import { FarmersList } from '@/pages/farmers/FarmersList'
import { FarmerProfile } from '@/pages/farmers/FarmerProfile'
import { RequestsInbox } from '@/pages/requests/RequestsInbox'
import { NewBooking } from '@/pages/bookings/NewBooking'
import { Schedule } from '@/pages/schedule/Schedule'
import { PublicQueue, QueueManage } from '@/pages/queue/QueueBoard'
import { MyJobs } from '@/pages/op/MyJobs'
import { JobScreen } from '@/pages/op/JobScreen'
import { DieselFill } from '@/pages/op/DieselFill'
import { MyPay } from '@/pages/op/MyPay'
import { Breakdown } from '@/pages/op/Breakdown'
import { Khata } from '@/pages/billing/Khata'
import { FarmerBillPage } from '@/pages/billing/FarmerBillPage'
import { Reminders } from '@/pages/billing/Reminders'
import { PublicBill } from '@/pages/billing/PublicBill'
import { Tools } from '@/pages/tools/Tools'
import { Machines } from '@/pages/fleet/Machines'
import { MachineDetail } from '@/pages/fleet/MachineDetail'
import { ServiceBoard } from '@/pages/fleet/ServiceBoard'
import { Parts, Preseason } from '@/pages/fleet/Parts'
import { DieselLog } from '@/pages/fleet/DieselLog'
import { Rain } from '@/pages/rain/Rain'
import { Dashboard } from '@/pages/owner/Dashboard'
import { Emi } from '@/pages/owner/Emi'
import { Demand } from '@/pages/owner/Demand'
import { VillageMap } from '@/pages/owner/VillageMap'
import { KisanBook } from '@/pages/kisan/KisanBook'
import { KisanBookings } from '@/pages/kisan/KisanBookings'
import { KisanHome } from '@/pages/kisan/KisanHome'
import { KisanPassword } from '@/pages/kisan/KisanPassword'
import { KisanProfile } from '@/pages/kisan/KisanProfile'
import { KisanShell } from '@/pages/kisan/KisanShell'
import { Payroll } from '@/pages/owner/Payroll'
import { Messages } from '@/pages/owner/Messages'
import { SettingsPage } from '@/pages/owner/SettingsPage'
import { Passbook } from '@/pages/public/Passbook'
import { ShashiAssistant } from '@/components/shashi/ShashiAssistant'
import type { Role } from '@/types'

const OM: Role[] = ['OWNER', 'MANAGER']
const OWNER: Role[] = ['OWNER']

// Each placeholder is replaced by its real page as the build goes on (see the frontend plan).
const desk: { path: string; titleKey?: string; title?: string; roles: Role[]; element?: React.ReactNode }[] = [
  { path: '/dashboard', roles: OWNER, element: <Dashboard /> },
  { path: '/today', roles: OM, element: <TodayBoard /> },
  { path: '/requests', roles: OM, element: <RequestsInbox /> },
  { path: '/bookings/new', roles: OM, element: <NewBooking /> },
  { path: '/bookings/:id', title: 'Booking', roles: OM },
  { path: '/schedule', roles: OM, element: <Schedule /> },
  { path: '/queue/manage', roles: OM, element: <QueueManage /> },
  { path: '/farmers', roles: OM, element: <FarmersList /> },
  { path: '/farmers/:id', roles: OM, element: <FarmerProfile /> },
  // Groups were taken out of the app: an old link lands on the farmers list
  { path: '/groups', roles: OM, element: <Navigate to="/farmers" replace /> },
  { path: '/rain', roles: OM, element: <Rain /> },
  { path: '/tools', roles: OM, element: <Tools /> },
  { path: '/tools/overdue', roles: OM, element: <Tools overdueOnly /> },
  { path: '/khata', roles: OM, element: <Khata /> },
  { path: '/billing/:farmerId', roles: OM, element: <FarmerBillPage /> },
  { path: '/reminders', roles: OM, element: <Reminders /> },
  { path: '/messages', roles: OM, element: <Messages /> },
  { path: '/machines', roles: [...OM, 'MECHANIC'], element: <Machines /> },
  { path: '/machines/:id', roles: [...OM, 'MECHANIC'], element: <MachineDetail /> },
  { path: '/diesel', roles: OM, element: <DieselLog /> },
  { path: '/emi', roles: OWNER, element: <Emi /> },
  { path: '/demand', roles: OWNER, element: <Demand /> },
  { path: '/village-map', roles: OM, element: <VillageMap /> },
  { path: '/payroll', roles: OWNER, element: <Payroll /> },
  { path: '/settings', roles: OWNER, element: <SettingsPage /> },
  { path: '/mechanic', roles: ['MECHANIC', 'OWNER', 'MANAGER'], element: <ServiceBoard /> },
  { path: '/mechanic/breakdowns', roles: ['MECHANIC', 'OWNER', 'MANAGER'], element: <ServiceBoard historyOnly /> },
  { path: '/parts', roles: ['OWNER', 'MANAGER', 'MECHANIC'], element: <Parts /> },
  { path: '/parts/preseason', roles: ['MECHANIC', 'OWNER', 'MANAGER'], element: <Preseason /> },
]

const phone = [
  { path: '/op/jobs', element: <MyJobs /> },
  { path: '/op/jobs/:id', element: <JobScreen /> },
  { path: '/op/diesel', element: <DieselFill /> },
  { path: '/op/pay', element: <MyPay /> },
  { path: '/op/breakdown', element: <Breakdown /> },
]

function Home() {
  const { user, loading } = useAuth()
  if (loading) return null
  return <Navigate to={user ? HOME_BY_ROLE[user.role] : '/'} replace />
}

/** Signed-in staff skip the landing page and go to their own home */
function Start() {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? <Navigate to={HOME_BY_ROLE[user.role]} replace /> : <Landing />
}

export default function App() {
  return (
    <>
    <Routes>
      <Route path="/" element={<Start />} />
      <Route path="/login" element={<Login />} />

      {/* Public pages, no login */}
      <Route path="/queue" element={<PublicQueue />} />
      <Route path="/bill/:token" element={<PublicBill />} />
      <Route path="/f/:token" element={<Passbook />} />

      {/* Farmer app: its own login, never the staff screens */}
      {/* The farmer login lives on the home page */}
      <Route path="/kisan/login" element={<Navigate to="/" replace />} />
      <Route element={<KisanShell />}>
        <Route path="/kisan" element={<KisanHome />} />
        <Route path="/kisan/book" element={<KisanBook />} />
        <Route path="/kisan/bookings" element={<KisanBookings />} />
        <Route path="/kisan/password" element={<KisanPassword />} />
        <Route path="/kisan/profile" element={<KisanProfile />} />
      </Route>

      <Route element={<RequireRole roles={['OWNER', 'MANAGER', 'MECHANIC']}><AppShell /></RequireRole>}>
        {desk.map((r) => (
          <Route
            key={r.path}
            path={r.path}
            element={<RequireRole roles={r.roles}>{r.element ?? <Placeholder titleKey={r.titleKey} title={r.title} />}</RequireRole>}
          />
        ))}
      </Route>

      <Route element={<RequireRole roles={['OPERATOR']}><PhoneShell /></RequireRole>}>
        {phone.map((r) => (
          <Route key={r.path} path={r.path} element={r.element} />
        ))}
      </Route>

      <Route path="*" element={<Home />} />
    </Routes>
    {/* Ramu, the AI guide, on every page */}
    <ShashiAssistant />
    </>
  )
}
