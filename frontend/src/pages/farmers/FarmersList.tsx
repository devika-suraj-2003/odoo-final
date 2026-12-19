import { toId } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Phone, Plus, Search } from 'lucide-react'
import { api } from '@/api/api'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { ReliabilityBadge } from '@/components/ReliabilityBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { AddFarmerDialog } from './AddFarmerDialog'

export function FarmersList() {
  const { t } = useT()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const villageId = toId(params.get('village'))
  const [adding, setAdding] = useState(false)

  const villages = useQuery({ queryKey: ['villages'], queryFn: api.villages.list })
  const farmers = useQuery({ queryKey: ['farmers', search, villageId], queryFn: () => api.farmers.list({ search, villageId }) })

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title={t('nav.farmers')} description={t('farmer.listHint')} actions={<Button onClick={() => setAdding(true)}><Plus /> {t('farmer.add')}</Button>} />

      <Card className="gap-0 py-0">
        <div className="flex flex-wrap gap-3 border-b p-4">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setParam('search', e.target.value)} placeholder={t('top.search')} className="pl-8" />
          </div>
          <Select value={villageId ? String(villageId) : 'all'} onValueChange={(v) => setParam('village', v === 'all' ? '' : v)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('farmer.allVillages')}</SelectItem>
              {villages.data?.map((v) => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="p-0">
          <QueryState query={farmers} isEmpty={(d) => d.items.length === 0}>
            {(d) => (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-5">{t('common.farmer')}</TableHead>
                    <TableHead>{t('login.phone')}</TableHead>
                    <TableHead>{t('common.village')}</TableHead>
                    <TableHead>{t('farmer.reliability')}</TableHead>
                    <TableHead className="pr-5 text-right">{t('farmer.balance')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.items.map((f) => (
                    <TableRow key={f.id} className="cursor-pointer" onClick={() => navigate(`/farmers/${f.id}`)}>
                      <TableCell className="pl-5">
                        <div className="flex items-center gap-3">
                          <span className="grid size-8 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                            {f.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
                          </span>
                          <span className="font-medium">{f.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground"><Phone className="mr-1.5 inline size-3.5" />{f.phone.replace(/(\d{5})(\d{5})/, '$1 $2')}</TableCell>
                      <TableCell>{f.villageName}</TableCell>
                      <TableCell><ReliabilityBadge score={f.reliabilityScore} /></TableCell>
                      <TableCell className={`pr-5 text-right tabular-nums ${f.balance ? 'font-medium text-rose-700' : 'text-muted-foreground'}`}>{formatRupees(f.balance ?? 0)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </QueryState>
        </div>
      </Card>

      <AddFarmerDialog open={adding} onOpenChange={setAdding} defaultPhone={/^\d{10}$/.test(search) ? search : undefined} onCreated={(f) => navigate(`/farmers/${f.id}?addField=1`)} />
    </div>
  )
}
