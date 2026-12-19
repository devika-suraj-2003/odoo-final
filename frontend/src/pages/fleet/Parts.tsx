import type { Id } from '@/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MessageCircle, Minus, Plus } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useT } from '@/i18n/I18nProvider'
import { whatsappLink } from '@/lib/booking'
import { cn } from '@/lib/utils'

const SUPPLIER = '9826011111'

export function Parts() {
  const { t } = useT()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['parts'], queryFn: api.parts.list })
  const adjust = useMutation({ mutationFn: ({ id, d }: { id: Id; d: number }) => api.parts.adjust(id, d), onSuccess: () => qc.invalidateQueries({ queryKey: ['parts'] }), onError: (e) => toast.error(toApiError(e).error) })
  return (
    <div>
      <PageHeader title={t('nav.parts')} description={t('parts.hint')} />
      <QueryState query={q}>
        {(parts) => (
          <Card className="gap-0 py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">{t('parts.part')}</TableHead>
                  <TableHead>{t('parts.for')}</TableHead>
                  <TableHead>{t('parts.min')}</TableHead>
                  <TableHead className="text-center">{t('parts.inStore')}</TableHead>
                  <TableHead className="pr-5 text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {parts.map((p) => {
                  const low = p.qty < p.minQty
                  return (
                    <TableRow key={p.id} className={cn(low && 'bg-red-50/50')}>
                      <TableCell className="pl-5 font-medium">{p.name}</TableCell>
                      <TableCell className="text-muted-foreground">{p.forType === 'ANY' ? t('parts.any') : t(`machine.${p.forType}`)}</TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">{p.minQty}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-2">
                          <Button size="icon" variant="outline" className="size-7" aria-label={t('parts.use')} onClick={() => adjust.mutate({ id: p.id, d: -1 })}><Minus /></Button>
                          <span className={cn('w-8 text-center font-semibold tabular-nums', low && 'text-red-600')}>{p.qty}</span>
                          <Button size="icon" variant="outline" className="size-7" aria-label={t('parts.add')} onClick={() => adjust.mutate({ id: p.id, d: 1 })}><Plus /></Button>
                        </div>
                      </TableCell>
                      <TableCell className="pr-5 text-right">
                        {low && (
                          <Button size="sm" variant="outline" className="text-[#128C7E]" asChild>
                            <a href={whatsappLink(SUPPLIER, `Namaste, Dharti Agri Rentals ko ${p.minQty * 2 - p.qty} x ${p.name} chahiye. Kab tak bhej sakte hain?`)} target="_blank" rel="noreferrer"><MessageCircle /> {t('parts.order')}</a>
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </QueryState>
    </div>
  )
}

export function Preseason() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['preseason'], queryFn: api.parts.preseason })
  return (
    <div>
      <PageHeader title={t('nav.preseason')} description={t('pre.hint')} />
      <QueryState query={q}>
        {(rows) => {
          const short = rows.filter((r) => r.short > 0)
          return (
            <>
              <div className={cn('mb-5 rounded-xl p-4 text-sm font-medium', short.length ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-800')}>
                {short.length ? t('pre.short', { n: String(short.length) }) : t('pre.ready')}
              </div>
              <Card className="gap-0 py-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">{t('parts.part')}</TableHead>
                      <TableHead className="text-right">{t('pre.need')}</TableHead>
                      <TableHead className="text-right">{t('parts.inStore')}</TableHead>
                      <TableHead className="pr-5 text-right">{t('pre.toBuy')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.part.id}>
                        <TableCell className="pl-5 font-medium">{r.part.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.need}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.part.qty}</TableCell>
                        <TableCell className={cn('pr-5 text-right font-semibold tabular-nums', r.short ? 'text-red-600' : 'text-green-700')}>{r.short || '✓'}</TableCell>
                      </TableRow>
                    ))}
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
