import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { api, toApiError, type NewFarmer } from '@/api/api'
import { FormField } from '@/components/FormField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'
import type { Farmer } from '@/types'

export function AddFarmerDialog({ open, onOpenChange, defaultPhone, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; defaultPhone?: string; onCreated?: (f: Farmer) => void }) {
  const { t } = useT()
  const qc = useQueryClient()
  const villages = useQuery({ queryKey: ['villages'], queryFn: api.villages.list })
  const groups = useQuery({ queryKey: ['groups'], queryFn: api.groups.list })

  const schema = z.object({
    name: z.string().trim().min(3, t('farmer.nameInvalid')),
    phone: z.string().regex(PHONE_REGEX, t('login.phoneInvalid')),
    villageId: z.coerce.number<string | number>().int().positive(t('farmer.villageRequired')),
    groupId: z.string().optional(),
    language: z.enum(['hi', 'en']),
  })
  type Values = z.infer<typeof schema>

  const form = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    values: { name: '', phone: defaultPhone ?? '', villageId: 0, groupId: 'none', language: 'hi' },
  })
  const e = form.formState.errors

  const mutation = useMutation({
    mutationFn: (v: Values) => {
      const input: NewFarmer = { name: v.name, phone: v.phone, villageId: v.villageId, language: v.language, groupId: v.groupId && v.groupId !== 'none' ? Number(v.groupId) : null }
      return api.farmers.create(input)
    },
    onSuccess: (farmer) => {
      qc.invalidateQueries({ queryKey: ['farmers'] })
      qc.invalidateQueries({ queryKey: ['groups'] })
      toast.success(t('farmer.created', { name: farmer.name }))
      form.reset()
      onOpenChange(false)
      onCreated?.(farmer)
    },
    onError: (err) => {
      const apiErr = toApiError(err)
      if (apiErr.details?.phone) form.setError('phone', { message: apiErr.error })
      else toast.error(apiErr.error)
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('farmer.add')}</DialogTitle>
          <DialogDescription>{t('farmer.addHint')}</DialogDescription>
        </DialogHeader>
        <form id="add-farmer" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="grid gap-4" noValidate>
          <FormField label={t('signup.name')} htmlFor="f-name" error={e.name?.message}>
            <Input id="f-name" autoFocus aria-invalid={!!e.name} {...form.register('name')} />
          </FormField>
          <FormField label={t('login.phone')} htmlFor="f-phone" error={e.phone?.message}>
            <Input id="f-phone" inputMode="numeric" maxLength={10} aria-invalid={!!e.phone} {...form.register('phone')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t('common.village')} error={e.villageId?.message}>
              <Controller
                control={form.control}
                name="villageId"
                render={({ field }) => (
                  <Select value={field.value ? String(field.value) : ''} onValueChange={field.onChange}>
                    <SelectTrigger aria-invalid={!!e.villageId}><SelectValue placeholder={t('farmer.pickVillage')} /></SelectTrigger>
                    <SelectContent>
                      {villages.data?.map((v) => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label={t('farmer.group')}>
              <Controller
                control={form.control}
                name="groupId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t('farmer.noGroup')}</SelectItem>
                      {groups.data?.map((g) => <SelectItem key={g.id} value={String(g.id)}>{g.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </div>
          <FormField label={t('farmer.language')}>
            <Controller
              control={form.control}
              name="language"
              render={({ field }) => (
                <div className="grid grid-cols-2 gap-2">
                  {(['hi', 'en'] as const).map((l) => (
                    <button key={l} type="button" aria-pressed={field.value === l} onClick={() => field.onChange(l)}
                      className={`rounded-md border px-3 py-2 text-sm ${field.value === l ? 'border-primary bg-accent font-medium text-accent-foreground' : 'hover:bg-muted'}`}>
                      {l === 'hi' ? 'हिंदी' : 'English'}
                    </button>
                  ))}
                </div>
              )}
            />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button type="submit" form="add-farmer" disabled={mutation.isPending}>
            {mutation.isPending && <Loader2 className="animate-spin" />} {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
