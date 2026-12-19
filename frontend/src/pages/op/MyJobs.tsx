import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { format, isSameDay } from 'date-fns'
import { ChevronRight, MapPin, Phone } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { QueryState } from '@/components/QueryState'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'

export function MyJobs() {
  const { t } = useT()
  const { user } = useAuth()
  const q = useQuery({ queryKey: ['op-jobs'], queryFn: api.op.jobs })
  return (
    <div>
      <h1 className="text-xl font-semibold lg:text-2xl">{t('op.hello', { name: user?.name.split(' ')[0] ?? '' })}</h1>
      <QueryState query={q} isEmpty={(d) => d.length === 0}>
        {(jobs) => {
          const today = jobs.filter((j) => isSameDay(new Date(j.start!), new Date()))
          const left = today.filter((j) => j.status !== 'DONE').length
          return (
            <>
              <p className="mb-4 text-sm text-muted-foreground">{t('op.jobsLeft', { n: String(left), total: String(today.length) })}</p>
              <div className="grid gap-3 lg:grid-cols-2 lg:gap-4 2xl:grid-cols-3">
                {jobs.map((j) => {
                  const live = j.status === 'IN_PROGRESS'
                  return (
                    <div key={j.id} className={cn('rounded-xl border bg-card p-4 shadow-xs', live && 'border-amber-300 ring-2 ring-amber-200', j.status === 'DONE' && 'opacity-60')}>
                      <Link to={`/op/jobs/${j.id}`} className="flex items-start gap-3">
                        <div className="text-center">
                          <div className="text-lg font-semibold leading-tight">{format(new Date(j.start!), 'h:mm')}</div>
                          <div className="text-xs text-muted-foreground">{format(new Date(j.start!), 'a')}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-muted-foreground">#{j.token}</span>
                            <StatusBadge status={j.status} />
                          </div>
                          <div className="mt-1 text-lg font-semibold leading-snug">{j.farmerName}</div>
                          <div className="text-sm text-muted-foreground">{j.villageName} · {j.fieldName} · {j.estQty} {j.unit === 'HOUR' ? t('nb.hours') : t('nb.acres')}</div>
                          <div className="mt-1.5 flex items-center gap-1.5 text-sm"><MachineIcon type={j.machineType} className="size-6" /> {j.machineName}</div>
                        </div>
                        <ChevronRight className="mt-1 size-5 text-muted-foreground" />
                      </Link>
                      {j.status !== 'DONE' && (
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Button variant="outline" size="lg" asChild><a href={`tel:+91${j.farmerPhone}`}><Phone /> {t('farmer.call')}</a></Button>
                          <Button variant="outline" size="lg" asChild>
                            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${j.villageName}, Madhya Pradesh`)}`} target="_blank" rel="noreferrer"><MapPin /> {t('op.map')}</a>
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )
        }}
      </QueryState>
    </div>
  )
}
