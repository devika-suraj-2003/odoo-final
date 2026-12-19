import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { ArrowRight, Loader2 } from 'lucide-react'
import { api, toApiError } from '@/api/api'
import { FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useT } from '@/i18n/I18nProvider'
import { bighaToAcres, formatAcres } from '@/lib/units'
import { cn } from '@/lib/utils'

export function AddFieldDialog({ open, onOpenChange, farmerId, defaultVillageId }: { open: boolean; onOpenChange: (o: boolean) => void; farmerId: number; defaultVillageId?: number }) {
  const { t } = useT()
  const qc = useQueryClient()
  const districts = useQuery({ queryKey: ['districts'], queryFn: api.districts.list })
  const villages = useQuery({ queryKey: ['villages'], queryFn: api.villages.list })
  const defaultDistrict = villages.data?.find((v) => v.id === defaultVillageId)?.districtId

  const schema = z.object({
    name: z.string().trim().min(2, t('field.nameInvalid')),
    districtId: z.coerce.number<string | number>().int().positive(t('field.districtRequired')),
    villageId: z.coerce.number<string | number>().int().positive(t('farmer.villageRequired')),
    enteredUnit: z.enum(['BIGHA', 'ACRE']),
    enteredValue: z.coerce.number<string | number>().positive(t('field.sizeInvalid')).max(400, t('field.sizeTooBig')),
    crop: z.enum(['SOYBEAN', 'WHEAT', 'OTHER']),
  })
  type Values = z.infer<typeof schema>

  const form = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    values: { name: '', districtId: defaultDistrict ?? 0, villageId: defaultVillageId ?? 0, enteredUnit: 'BIGHA', enteredValue: '', crop: 'SOYBEAN' },
  })
  const e = form.formState.errors
  const [districtId, unit, rawValue] = form.watch(['districtId', 'enteredUnit', 'enteredValue'])
  const district = districts.data?.find((d) => d.id === Number(districtId))
  const value = Number(rawValue)
  const acres = district && value > 0 ? (unit === 'ACRE' ? value : bighaToAcres(value, district.bighaToAcre)) : null

  const mutation = useMutation({
    mutationFn: (v: Values) => api.fields.create({ farmerId, ...v }),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: ['farmer', farmerId] })
      toast.success(t('field.created', { acres: formatAcres(f.acres) }))
      form.reset()
      onOpenChange(false)
    },
    onError: (err) => toast.error(toApiError(err).error),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('field.add')}</DialogTitle>
          <DialogDescription>{t('field.addHint')}</DialogDescription>
        </DialogHeader>
        <form id="add-field" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4" noValidate>
          <FormField label={t('field.name')} htmlFor="fl-name" error={e.name?.message}>
            <Input id="fl-name" placeholder={t('field.namePlaceholder')} aria-invalid={!!e.name} {...form.register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('field.district')} error={e.districtId?.message}>
              <Controller control={form.control} name="districtId" render={({ field }) => (
                <Select value={field.value ? String(field.value) : ''} onValueChange={(v) => { field.onChange(v); form.setValue('villageId', 0) }}>
                  <SelectTrigger aria-invalid={!!e.districtId}><SelectValue placeholder={t('field.pickDistrict')} /></SelectTrigger>
                  <SelectContent>
                    {districts.data?.map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.name} · 1 bigha = {d.bighaToAcre} acre</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </FormField>
            <FormField label={t('common.village')} error={e.villageId?.message}>
              <Controller control={form.control} name="villageId" render={({ field }) => (
                <Select value={field.value ? String(field.value) : ''} onValueChange={field.onChange} disabled={!districtId}>
                  <SelectTrigger aria-invalid={!!e.villageId}><SelectValue placeholder={t('farmer.pickVillage')} /></SelectTrigger>
                  <SelectContent>
                    {villages.data?.filter((v) => v.districtId === Number(districtId)).map((v) => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )} />
            </FormField>
          </div>

          <FormField label={t('field.size')} htmlFor="fl-size" error={e.enteredValue?.message}>
            <div className="flex gap-2">
              <Input id="fl-size" type="number" inputMode="decimal" step="0.01" min="0" className="flex-1" aria-invalid={!!e.enteredValue} {...form.register('enteredValue')} />
              <Controller control={form.control} name="enteredUnit" render={({ field }) => (
                <div className="flex rounded-md border p-0.5">
                  {(['BIGHA', 'ACRE'] as const).map((u) => (
                    <button key={u} type="button" onClick={() => field.onChange(u)} aria-pressed={field.value === u}
                      className={cn('rounded px-3 text-sm', field.value === u ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                      {u === 'BIGHA' ? t('field.bigha') : t('field.acre')}
                    </button>
                  ))}
                </div>
              )} />
            </div>
          </FormField>

          {/* Live conversion: the field is saved once, in acres */}
          <div className={cn('flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm', acres ? 'border-green-200 bg-green-50 text-green-800' : 'bg-muted/50 text-muted-foreground')}>
            {acres && unit === 'BIGHA' ? (
              <>
                <span className="font-medium">{value} {t('field.bigha')}</span>
                <ArrowRight className="size-4" />
                <span className="font-semibold">{formatAcres(acres)}</span>
                <span className="text-green-700/70">{t('field.inDistrict', { district: district!.name })}</span>
              </>
            ) : acres ? (
              <span>{t('field.savedAs', { acres: formatAcres(acres) })}</span>
            ) : (
              t('field.conversionHint')
            )}
          </div>

          <FormField label={t('field.crop')}>
            <Controller control={form.control} name="crop" render={({ field }) => (
              <div className="grid grid-cols-3 gap-2">
                {(['SOYBEAN', 'WHEAT', 'OTHER'] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={field.value === c} onClick={() => field.onChange(c)}
                    className={cn('rounded-md border px-3 py-2 text-sm', field.value === c ? 'border-primary bg-accent font-medium text-accent-foreground' : 'hover:bg-muted')}>
                    {t(`crop.${c}`)}
                  </button>
                ))}
              </div>
            )} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" form="add-field" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />} {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
