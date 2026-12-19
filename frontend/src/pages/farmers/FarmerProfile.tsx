import { toId } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ArrowLeft, MapPin, Phone, Plus, Users } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { QueryState } from '@/components/QueryState'
import { ReliabilityBadge } from '@/components/ReliabilityBadge'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useT } from '@/i18n/I18nProvider'
import { formatAcres, formatRupees } from '@/lib/units'
import { AddFieldDialog } from './AddFieldDialog'

export function FarmerProfile() {
  const { t } = useT()
  const id = toId(useParams().id)!
  const [params, setParams] = useSearchParams()
  const [addingField, setAddingField] = useState(params.get('addField') === '1')
  const query = useQuery({ queryKey: ['farmer', id], queryFn: () => api.farmers.get(id) })

  return (
    <div className="mx-auto max-w-7xl">
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
        <Link to="/farmers"><ArrowLeft /> {t('nav.farmers')}</Link>
      </Button>
      <QueryState query={query} rows={6}>
        {(f) => (
          <div className="space-y-6">
            <Card className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-4">
                  <span className="grid size-14 place-items-center rounded-full bg-accent text-lg font-semibold text-accent-foreground">
                    {f.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                  </span>
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{f.name}</h1>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <a href={`tel:+91${f.phone}`} className="inline-flex items-center gap-1.5 hover:text-foreground"><Phone className="size-3.5" />{f.phone}</a>
                      <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5" />{f.villageName}</span>
                      {f.group && <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" />{f.group.name}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" asChild><a href={`tel:+91${f.phone}`}><Phone /> {t('farmer.call')}</a></Button>
                  <Button variant="outline" asChild><a href={`/f/f${f.id}`} target="_blank" rel="noreferrer">{t('farmer.passbook')}</a></Button>
                  <Button variant="outline" asChild><Link to={`/billing/${f.id}`}>{t('farmer.bill')}</Link></Button>
                  <Button asChild><Link to={`/bookings/new?farmer=${f.id}`}><Plus /> {t('nav.newBooking')}</Link></Button>
                </div>
              </div>

              <div className="mt-6 grid gap-4 border-t pt-5 sm:grid-cols-3">
                <div>
                  <div className="text-sm text-muted-foreground">{t('farmer.balance')}</div>
                  <div className={`mt-1 text-2xl font-semibold tabular-nums ${f.balance ? 'text-rose-700' : ''}`}>{formatRupees(f.balance ?? 0)}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">{t('farmer.totalLand')}</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{formatAcres(f.fields.reduce((s, x) => s + x.acres, 0))}</div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-sm text-muted-foreground">{t('farmer.reliability')} <ReliabilityBadge score={f.reliabilityScore} /></div>
                  <Progress value={f.reliabilityScore} className="mt-3" indicatorClassName={f.reliabilityScore >= 75 ? 'bg-green-600' : f.reliabilityScore >= 50 ? 'bg-amber-500' : 'bg-red-500'} />
                  <div className="mt-1.5 text-xs text-muted-foreground">{t('farmer.reliabilityHint')}</div>
                </div>
              </div>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="gap-0 py-0">
                <CardHeader className="flex flex-row items-center justify-between border-b py-4">
                  <CardTitle className="text-base">{t('farmer.fields')}</CardTitle>
                  <Button size="sm" variant="outline" onClick={() => setAddingField(true)}><Plus /> {t('field.add')}</Button>
                </CardHeader>
                <CardContent className="px-0">
                  {f.fields.length === 0 ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">{t('farmer.noFields')}</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-5">{t('field.name')}</TableHead>
                          <TableHead>{t('field.entered')}</TableHead>
                          <TableHead>{t('field.saved')}</TableHead>
                          <TableHead className="pr-5">{t('field.crop')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {f.fields.map((x) => (
                          <TableRow key={x.id}>
                            <TableCell className="pl-5 font-medium">{x.name}</TableCell>
                            <TableCell className="text-muted-foreground">{x.enteredValue} {x.enteredUnit === 'BIGHA' ? t('field.bigha') : t('field.acre')}</TableCell>
                            <TableCell className="font-medium tabular-nums">{formatAcres(x.acres)}</TableCell>
                            <TableCell className="pr-5">{t(`crop.${x.crop}`)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card className="gap-0 py-0">
                <CardHeader className="border-b py-4">
                  <CardTitle className="text-base">{t('farmer.bookings')}</CardTitle>
                </CardHeader>
                <CardContent className="divide-y px-0">
                  {f.bookings.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">{t('farmer.noBookings')}</div>}
                  {f.bookings.map((b) => (
                    <div key={b.id} className="flex items-center gap-3 px-5 py-3">
                      <MachineIcon type={b.machineType} />
                      <div className="flex-1">
                        <div className="text-sm font-medium">{t(`machine.${b.machineType}`)}</div>
                        <div className="text-xs text-muted-foreground">#{b.token} · {b.start ? format(new Date(b.start), 'd MMM, HH:mm') : t('status.WAITING_RAIN')}</div>
                      </div>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <AddFieldDialog open={addingField} onOpenChange={(o) => { setAddingField(o); if (!o && params.get('addField')) setParams({}, { replace: true }) }} farmerId={f.id} defaultVillageId={f.villageId} />
          </div>
        )}
      </QueryState>
    </div>
  )
}
