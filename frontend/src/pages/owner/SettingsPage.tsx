import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'
import { Loader2, Save } from 'lucide-react'
import { extra, type Settings } from '@/api/extra'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import { isHourly, type MachineType } from '@/types'

const TYPES: MachineType[] = ['TRACTOR_ROTAVATOR', 'TRACTOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']

export function SettingsPage() {
  const { t } = useT()
  const q = useQuery({ queryKey: ['settings'], queryFn: extra.settings.get })
  return (
    <div className="max-w-4xl">
      <PageHeader title={t('nav.settings')} description={t('set.hint')} />
      <QueryState query={q}>{(s) => <Form initial={s} />}</QueryState>
    </div>
  )
}

function Form({ initial }: { initial: Settings }) {
  const { t } = useT()
  const qc = useQueryClient()
  const [s, setS] = useState<Settings>(structuredClone(initial))
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({ mutationFn: () => extra.settings.save(s), onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['districts'] }); toast.success(t('set.saved')) } })
  const submit = () => {
    const bad = (['KHARIF', 'RABI'] as const).some((se) => TYPES.some((ty) => !(s.rates[se][ty] > 0))) || !(s.rainThreshold > 0) || s.bigha.some((b) => !(b.acresPerBigha > 0 && b.acresPerBigha < 2))
    if (bad) return setError(t('set.err'))
    setError(null)
    save.mutate()
  }
  const num = (v: string) => Number(v)
  return (
    <div className="space-y-5">
      <Card className="gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">{t('set.rates')}</h2>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">{t('set.active')}<div className="flex rounded-lg border p-1">
            {(['KHARIF', 'RABI'] as const).map((se) => (
              <button key={se} type="button" aria-pressed={s.season === se} onClick={() => setS({ ...s, season: se })} className={cn('rounded-md px-3 py-1 text-sm', s.season === se ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}>{t(`set.${se}`)}</button>
            ))}
          </div></div>
        </div>
        <div className="grid grid-cols-[1fr_140px_140px] items-center gap-3 text-sm">
          <span /><span className="font-medium">{t('set.KHARIF')}</span><span className="font-medium">{t('set.RABI')}</span>
          {TYPES.map((ty) => (
            <div key={ty} className="contents">
              <span className="flex items-center gap-2"><MachineIcon type={ty} /> {t(`machine.${ty}`)} <span className="text-xs text-muted-foreground">/{t(isHourly(ty) ? 'unit.hr' : 'unit.acre')}</span></span>
              {(['KHARIF', 'RABI'] as const).map((se) => (
                <Input key={se} type="number" min={1} value={s.rates[se][ty]} aria-label={`${ty} ${se}`} onChange={(e) => setS({ ...s, rates: { ...s.rates, [se]: { ...s.rates[se], [ty]: num(e.target.value) } } })} />
              ))}
            </div>
          ))}
        </div>
      </Card>
      <div className="grid gap-5 md:grid-cols-2">
        <Card className="gap-4 p-5">
          <h2 className="font-semibold">{t('set.bigha')}</h2>
          {s.bigha.map((b, i) => (
            <div key={b.districtId} className="flex items-center gap-3">
              <Label className="w-24">{b.name}</Label>
              <Input type="number" step="0.01" value={b.acresPerBigha} onChange={(e) => { const bigha = [...s.bigha]; bigha[i] = { ...b, acresPerBigha: num(e.target.value) }; setS({ ...s, bigha }) }} />
              <span className="text-sm whitespace-nowrap text-muted-foreground">{t('set.acrePerBigha')}</span>
            </div>
          ))}
        </Card>
        <Card className="gap-4 p-5">
          <h2 className="font-semibold">{t('set.rules')}</h2>
          {([['rainThreshold', 'set.rain', 'mm'], ['toolRate', 'set.toolRate', '₹'], ['deposit', 'set.deposit', '₹']] as const).map(([k, label, unit]) => (
            <div key={k} className="flex items-center gap-3">
              <Label className="w-40">{t(label)}</Label>
              <Input type="number" value={s[k]} onChange={(e) => setS({ ...s, [k]: num(e.target.value) })} />
              <span className="text-sm text-muted-foreground">{unit}</span>
            </div>
          ))}
          <div className="flex items-center gap-3">
            <Label className="w-40">{t('set.smsPhone')}</Label>
            <Input value={s.smsPhone} onChange={(e) => setS({ ...s, smsPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
          </div>
        </Card>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button size="lg" onClick={submit} disabled={save.isPending}>{save.isPending ? <Loader2 className="animate-spin" /> : <Save />} {t('common.save')}</Button>
    </div>
  )
}
