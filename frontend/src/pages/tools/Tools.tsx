import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { addDays, differenceInCalendarDays, format } from 'date-fns'
import { toast } from 'sonner'
import { AlertTriangle, Loader2, MessageCircle, Package, PackageCheck, Plus, Undo2, Wrench } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { PhotoInput } from '@/components/PhotoInput'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { settleTool, TOOL_DEPOSIT, TOOL_RATE, whatsappLink } from '@/lib/booking'
import { formatRupees, PHONE_REGEX } from '@/lib/units'
import { cn, toId } from '@/lib/utils'
import type { SmallTool, ToolRental } from '@/types'

const STATUS: Record<SmallTool['status'], string> = {
  IN_STORE: 'bg-green-50 text-green-700',
  OUT: 'bg-sky-50 text-sky-700',
  DAMAGED: 'bg-red-50 text-red-700',
}

export function Tools({ overdueOnly = false }: { overdueOnly?: boolean }) {
  const { t } = useT()
  const q = useQuery({ queryKey: ['tools'], queryFn: api.tools.list })
  const [tab, setTab] = useState<'out' | 'overdue'>(overdueOnly ? 'overdue' : 'out')
  const [renting, setRenting] = useState<SmallTool | null | 'pick'>(null)
  const [returning, setReturning] = useState<ToolRental | null>(null)

  return (
    <div>
      <PageHeader title={t('nav.tools')} description={t('tools.hint')} actions={<Button onClick={() => setRenting('pick')}><Plus /> {t('tools.rentOut')}</Button>} />
      <QueryState query={q}>
        {({ tools, rentals }) => {
          const overdue = rentals.filter((r) => new Date(r.dueAt) < new Date())
          const shown = tab === 'overdue' ? overdue : rentals
          return (
            <>
              <div className="mb-5 grid gap-4 sm:grid-cols-3">
                <StatCard label={t('tools.inStore')} value={String(tools.filter((x) => x.status === 'IN_STORE').length)} icon={PackageCheck} tone="green" />
                <StatCard label={t('tools.out')} value={String(rentals.length)} icon={Package} tone="sky" />
                <StatCard label={t('tools.overdue')} value={String(overdue.length)} icon={AlertTriangle} tone="rose" hint={t('tools.overdueHint', { rate: formatRupees(TOOL_RATE) })} />
              </div>

              <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                {tools.map((tool) => (
                  <button key={tool.id} type="button" disabled={tool.status !== 'IN_STORE'} onClick={() => setRenting(tool)}
                    className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4 text-left transition-colors enabled:hover:border-primary disabled:cursor-default">
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-medium">{tool.name}</span>
                      {tool.status === 'DAMAGED' && <Wrench className="size-4 text-red-600" />}
                    </span>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[tool.status])}>{t(`tools.status.${tool.status}`)}</span>
                  </button>
                ))}
              </div>

              <Card className="gap-0 py-0">
                <div className="flex items-center justify-between border-b px-5 py-3">
                  <h2 className="font-semibold">{t('tools.rentals')}</h2>
                  <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                    <TabsList>
                      <TabsTrigger value="out">{t('tools.allOut')} ({rentals.length})</TabsTrigger>
                      <TabsTrigger value="overdue">{t('tools.overdue')} ({overdue.length})</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
                {shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{t('q.none')}</p>}
                <div className="divide-y">
                  {shown.map((r) => {
                    const late = differenceInCalendarDays(new Date(), new Date(r.dueAt))
                    const msg = `राम राम ${r.farmerName?.split(' ')[0]} जी, ${r.toolName} लौटाने की तारीख़ ${format(new Date(r.dueAt), 'd/M')} थी। देरी पर ₹${TOOL_RATE} रोज़ लगता है। कृपया जल्दी लौटा दें। - धरती कृषि सेवा`
                    return (
                      <div key={r.id} className={cn('flex flex-wrap items-center gap-4 px-5 py-3.5', late > 0 && 'bg-red-50/50')}>
                        <div className="min-w-48 flex-1">
                          <div className="font-medium">{r.toolName}</div>
                          <div className="text-sm text-muted-foreground">{r.farmerName} · {t('tools.since', { date: format(new Date(r.outAt), 'd MMM') })}</div>
                        </div>
                        <div className="text-sm">
                          <div className={cn(late > 0 ? 'font-medium text-red-600' : 'text-muted-foreground')}>
                            {late > 0 ? t('tools.lateBy', { n: String(late) }) : t('tools.due', { date: format(new Date(r.dueAt), 'd MMM') })}
                          </div>
                          <div className="text-xs text-muted-foreground">{t('tools.depositHeld', { amount: formatRupees(r.deposit) })}</div>
                        </div>
                        {late > 0 && (
                          <Button size="icon" variant="ghost" className="text-[#128C7E]" asChild aria-label="WhatsApp">
                            <a href={whatsappLink(r.farmerPhone ?? '', msg)} target="_blank" rel="noreferrer"><MessageCircle /></a>
                          </Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => setReturning(r)}><Undo2 /> {t('tools.return')}</Button>
                      </div>
                    )
                  })}
                </div>
              </Card>

              <RentDialog open={renting !== null} onOpenChange={(o) => !o && setRenting(null)} tools={tools} preset={renting !== 'pick' ? renting : null} />
              <ReturnDialog rental={returning} onClose={() => setReturning(null)} />
            </>
          )
        }}
      </QueryState>
    </div>
  )
}

function RentDialog({ open, onOpenChange, tools, preset }: { open: boolean; onOpenChange: (o: boolean) => void; tools: SmallTool[]; preset: SmallTool | null }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [toolId, setToolId] = useState('')
  const [phone, setPhone] = useState('')
  const [days, setDays] = useState(3)
  const [condition, setCondition] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const chosen = preset ? String(preset.id) : toolId
  const lookup = useQuery({ queryKey: ['farmer-phone', phone], queryFn: () => api.farmers.byPhone(phone), enabled: PHONE_REGEX.test(phone) })
  const rent = useMutation({
    mutationFn: () => api.tools.rent({ toolId: toId(chosen)!, farmerId: lookup.data!.id, days, condition: condition.trim(), photo: photo! }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tools'] }); toast.success(t('tools.rented', { name: lookup.data!.name })); onOpenChange(false); setPhone(''); setToolId(''); setCondition(''); setPhoto(null) },
    onError: (e) => toast.error(toApiError(e).error),
  })
  const submit = () => {
    const e: Record<string, string> = {}
    if (!chosen) e.tool = t('tools.errTool')
    if (!lookup.data) e.phone = t('nb.errFarmer')
    if (condition.trim().length < 2) e.condition = t('tools.errCondition')
    if (!photo) e.photo = t('tools.errPhoto')
    setErrors(e)
    if (!Object.keys(e).length) rent.mutate()
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('tools.rentOut')}</DialogTitle>
          <DialogDescription>{t('tools.rentHint', { rate: formatRupees(TOOL_RATE), deposit: formatRupees(TOOL_DEPOSIT) })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormField label={t('tools.tool')} error={errors.tool}>
            <Select value={chosen} onValueChange={setToolId} disabled={!!preset}>
              <SelectTrigger aria-invalid={!!errors.tool}><SelectValue placeholder={t('nb.pick')} /></SelectTrigger>
              <SelectContent>{tools.filter((x) => x.status === 'IN_STORE' || x.id === preset?.id).map((x) => <SelectItem key={x.id} value={String(x.id)}>{x.name}</SelectItem>)}</SelectContent>
            </Select>
          </FormField>
          <FormField label={t('login.phone')} htmlFor="tr-phone" error={errors.phone} hint={lookup.data ? <span className="font-medium text-foreground">{lookup.data.name}</span> : PHONE_REGEX.test(phone) && lookup.data === null ? t('nb.notFound') : undefined}>
            <Input id="tr-phone" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} aria-invalid={!!errors.phone} />
          </FormField>
          <div>
            <div className="mb-1.5 text-sm font-medium">{t('tools.days')}</div>
            <div className="flex gap-2">
              {[1, 2, 3, 5, 7].map((d) => (
                <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={cn('flex-1 rounded-lg border py-2 text-sm', days === d ? 'border-primary bg-accent font-medium' : 'hover:bg-muted/50')}>{d}</button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">{t('tools.returnBy', { date: format(addDays(new Date(), days), 'EEE d MMM') })}</p>
          </div>
          <FormField label={t('tools.condition')} htmlFor="tr-cond" error={errors.condition}>
            <Input id="tr-cond" value={condition} onChange={(e) => setCondition(e.target.value)} placeholder={t('tools.conditionHint')} aria-invalid={!!errors.condition} />
          </FormField>
          <PhotoInput value={photo} onChange={setPhoto} label={t('tools.photo')} error={errors.photo} />
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/60 p-3 text-sm">
            <div><div className="text-xs text-muted-foreground">{t('tools.rent')}</div><div className="font-semibold">{formatRupees(days * TOOL_RATE)}</div></div>
            <div><div className="text-xs text-muted-foreground">{t('tools.collectDeposit')}</div><div className="font-semibold">{formatRupees(TOOL_DEPOSIT)}</div></div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={rent.isPending}>{rent.isPending && <Loader2 className="animate-spin" />} {t('tools.giveTool')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ReturnDialog({ rental, onClose }: { rental: ToolRental | null; onClose: () => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [damaged, setDamaged] = useState(false)
  const [damage, setDamage] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const s = rental ? settleTool(rental.outAt, rental.dueAt, new Date(), damaged ? Number(damage) || 0 : 0) : null
  const give = useMutation({
    mutationFn: () => api.tools.giveBack(rental!.id, { damage: damaged ? Number(damage) : 0, damageNote: note }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['tools'] })
      qc.invalidateQueries({ queryKey: ['khata'] })
      toast.success(t('tools.returned', { refund: formatRupees(r.refund) }))
      onClose(); setDamaged(false); setDamage(''); setNote('')
    },
  })
  const submit = () => {
    if (damaged && !(Number(damage) > 0)) return setError(t('tools.errDamage'))
    if (damaged && note.trim().length < 3) return setError(t('tools.errDamageNote'))
    setError(null)
    give.mutate()
  }
  const line = (label: string, value: string, cls = '') => <div className={cn('flex justify-between', cls)}><span>{label}</span><span className="tabular-nums">{value}</span></div>
  return (
    <Dialog open={!!rental} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('tools.returnTitle', { tool: rental?.toolName ?? '' })}</DialogTitle>
          <DialogDescription>{rental?.farmerName}</DialogDescription>
        </DialogHeader>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-green-600" checked={damaged} onChange={(e) => setDamaged(e.target.checked)} /> {t('tools.isDamaged')}
        </label>
        {damaged && (
          <div className="grid grid-cols-[120px_1fr] gap-3">
            <Input type="number" min={1} placeholder="₹" value={damage} onChange={(e) => setDamage(e.target.value)} aria-label={t('tools.damageAmount')} />
            <Input placeholder={t('tools.damageNote')} value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('tools.damageNote')} />
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {s && (
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="text-xs font-medium text-muted-foreground">{t('tools.toKhata')}</div>
              {line(t('tools.rentLine', { n: String(s.rentDays) }), formatRupees(s.rent))}
              {s.lateDays > 0 && line(t('tools.lateLine', { n: String(s.lateDays) }), formatRupees(s.lateFee), 'text-red-600')}
              {s.extraDamage > 0 && line(t('tools.extraDamage'), formatRupees(s.extraDamage), 'text-red-600')}
            </div>
            <div className="space-y-1.5 rounded-lg border p-3">
              <div className="text-xs font-medium text-muted-foreground">{t('tools.deposit')}</div>
              {line(t('tools.depositHeldShort'), formatRupees(TOOL_DEPOSIT))}
              {s.damage > 0 && line(t('tools.damageCut'), `− ${formatRupees(Math.min(s.damage, TOOL_DEPOSIT))}`, 'text-red-600')}
              {line(t('tools.giveBack'), formatRupees(s.refund), 'border-t pt-1.5 text-base font-semibold text-green-700')}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={submit} disabled={give.isPending}>{give.isPending && <Loader2 className="animate-spin" />} {t('tools.confirmReturn')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
