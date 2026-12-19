import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, Route, Sparkles } from 'lucide-react'
import { extra } from '@/api/extra'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useT } from '@/i18n/I18nProvider'
import type { Booking } from '@/types'

// Village positions (lon, lat). Real data comes from the villages table.
const POS: Record<string, [number, number]> = {
  Yard: [75.86, 22.72], Sanwer: [75.83, 22.97], Depalpur: [75.54, 22.85], Hatod: [75.74, 22.79], Betma: [75.62, 22.68],
  Simrol: [75.91, 22.54], Sonkatch: [76.35, 22.97], Hatpipliya: [76.27, 22.93], 'Tonk Khurd': [76.12, 23.02],
}
const KMH = 25
function km(a: string, b: string) {
  const [x1, y1] = POS[a] ?? POS.Yard
  const [x2, y2] = POS[b] ?? POS.Yard
  const dx = (x2 - x1) * 102.6 // km per degree of longitude at 22.8°N
  const dy = (y2 - y1) * 111
  return Math.sqrt(dx * dx + dy * dy) * 1.3 // roads are not straight
}
const routeKm = (jobs: Booking[]) => jobs.reduce((s, j, i) => s + km(i === 0 ? 'Yard' : jobs[i - 1].villageName!, j.villageName!), 0)

/** Nearest village next, starting from the yard. */
function bestOrder(jobs: Booking[]) {
  const left = [...jobs]
  const out: Booking[] = []
  let at = 'Yard'
  while (left.length) {
    left.sort((a, b) => km(at, a.villageName!) - km(at, b.villageName!))
    const next = left.shift()!
    out.push(next)
    at = next.villageName!
  }
  return out
}

export function OptimiseDay({ jobs }: { jobs: Booking[] }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const byMachine = new Map<number, Booking[]>()
  for (const j of jobs.filter((x) => x.status === 'CONFIRMED' && x.machineId)) byMachine.set(j.machineId!, [...(byMachine.get(j.machineId!) ?? []), j])
  const plans = [...byMachine.values()].filter((list) => list.length > 1).map((list) => {
    const now = [...list].sort((a, b) => a.start!.localeCompare(b.start!))
    const best = bestOrder(now)
    return { machine: now[0].machineName, now, best, saved: routeKm(now) - routeKm(best) }
  }).filter((p) => p.saved > 1)
  const totalKm = plans.reduce((s, p) => s + p.saved, 0)
  const apply = useMutation({
    mutationFn: async () => { for (const p of plans) await extra.optimise.apply(p.best.map((b) => b.id)) },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bookings'] }); setOpen(false); toast.success(t('opt.applied', { km: String(Math.round(totalKm)) })) },
  })
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Sparkles /> {t('opt.button')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Route className="size-5 text-primary" /> {t('opt.title')}</DialogTitle>
            <DialogDescription>{plans.length ? t('opt.saves', { km: String(Math.round(totalKm)), min: String(Math.round((totalKm / KMH) * 60)), litres: String(Math.round(totalKm / 4)) }) : t('opt.already')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {plans.map((p) => (
              <div key={p.machine} className="rounded-lg border p-3 text-sm">
                <div className="mb-2 font-medium">{p.machine} <span className="font-normal text-green-700">· −{Math.round(p.saved)} km</span></div>
                <div className="flex flex-wrap items-center gap-1 text-muted-foreground line-through decoration-red-400">{p.now.map((j, i) => <span key={j.id} className="flex items-center gap-1">{i > 0 && <ArrowRight className="size-3" />}{j.villageName}</span>)}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1 font-medium text-green-800">{p.best.map((j, i) => <span key={j.id} className="flex items-center gap-1">{i > 0 && <ArrowRight className="size-3" />}{j.villageName} #{j.token}</span>)}</div>
              </div>
            ))}
            {plans.length > 0 && <p className="text-xs text-muted-foreground">{t('opt.note')}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
            {plans.length > 0 && <Button onClick={() => apply.mutate()} disabled={apply.isPending}>{t('opt.apply')}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
