import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CircleAlert, Tractor, Wrench } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import type { MachineStatus, MachineType } from '@/types'
import { hoursToService, SERVICE_SOON } from './fleetUtil'

export const MACHINE_STATUS: Record<MachineStatus, string> = {
  AVAILABLE: 'bg-green-50 text-green-700',
  BUSY: 'bg-amber-50 text-amber-700',
  BROKEN: 'bg-red-50 text-red-700',
  SERVICE: 'bg-sky-50 text-sky-700',
}

export function Machines() {
  const { t } = useT()
  const navigate = useNavigate()
  const [type, setType] = useState<MachineType | 'ALL'>('ALL')
  const q = useQuery({ queryKey: ['machines'], queryFn: api.machines.list })
  return (
    <div>
      <PageHeader title={t('nav.machines')} description={t('fleet.hint')} />
      <QueryState query={q}>
        {(list) => {
          const due = list.filter((m) => { const h = hoursToService(m); return h !== null && h <= SERVICE_SOON })
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-3">
                <StatCard label={t('fleet.working')} value={`${list.filter((m) => m.status !== 'BROKEN').length} / ${list.length}`} icon={Tractor} tone="green" />
                <StatCard label={t('fleet.broken')} value={String(list.filter((m) => m.status === 'BROKEN').length)} icon={CircleAlert} tone="rose" />
                <StatCard label={t('fleet.serviceDue')} value={String(due.length)} icon={Wrench} tone="amber" hint={t('fleet.serviceDueHint', { n: String(SERVICE_SOON) })} />
              </div>
              <Card className="gap-0 py-0">
                <div className="border-b p-4">
                  <Tabs value={type} onValueChange={(v) => setType(v as typeof type)}>
                    <TabsList>
                      <TabsTrigger value="ALL">{t('sch.all')}</TabsTrigger>
                      {(['TRACTOR_ROTAVATOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER'] as MachineType[]).map((m) => <TabsTrigger key={m} value={m}>{t(`machine.${m}`)}</TabsTrigger>)}
                    </TabsList>
                  </Tabs>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('sch.machine')}</TableHead>
                      <TableHead>{t('fleet.status')}</TableHead>
                      <TableHead>{t('fleet.engineHours')}</TableHead>
                      <TableHead className="w-64 pr-5">{t('fleet.nextService')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.filter((m) => type === 'ALL' || m.type === type).map((m) => {
                      const h = hoursToService(m)
                      return (
                        <TableRow key={m.id} className="cursor-pointer" onClick={() => navigate(`/machines/${m.id}`)}>
                          <TableCell className="pl-5"><div className="flex items-center gap-2.5"><MachineIcon type={m.type} /><span className="font-medium">{m.name}</span></div></TableCell>
                          <TableCell><span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', MACHINE_STATUS[m.status])}>{t(`mstatus.${m.status}`)}</span></TableCell>
                          <TableCell className="tabular-nums">{m.engineHours ? m.engineHours.toLocaleString('en-IN') : '—'}</TableCell>
                          <TableCell className="pr-5">
                            {h === null ? <span className="text-sm text-muted-foreground">{t('fleet.noEngine')}</span> : (
                              <div>
                                <div className={cn('mb-1 text-xs', h < 0 ? 'font-medium text-red-600' : h <= SERVICE_SOON ? 'font-medium text-amber-700' : 'text-muted-foreground')}>
                                  {h < 0 ? t('fleet.overdueBy', { n: String(-h) }) : t('fleet.hoursLeft', { n: String(h) })}
                                </div>
                                <Progress value={Math.min(100, ((m.serviceIntervalHours - h) / m.serviceIntervalHours) * 100)} className="h-1.5" indicatorClassName={h < 0 ? 'bg-red-500' : h <= SERVICE_SOON ? 'bg-amber-500' : 'bg-green-600'} />
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </Card>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
