import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { Sheet, SheetContent } from '@/components/ui/sheet'

export function AppShell() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  return (
    <div className="app-bg flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 lg:block">
        <Sidebar />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="border-0 p-0">
          <Sidebar onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setOpen(true)} />
        <main className="flex-1 p-4 md:px-8 md:py-7">
          <div key={location.pathname} className="page-in"><Outlet /></div>
        </main>
      </div>
    </div>
  )
}
