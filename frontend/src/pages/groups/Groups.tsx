import { useQuery } from '@tanstack/react-query'
import { Crown, Users } from 'lucide-react'
import { api } from '@/api/api'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'
import { STANDARD_RATES, type MachineType } from '@/types'

export function Groups() {
  const { t } = useT()
  const query = useQuery({ queryKey: ['groups'], queryFn: api.groups.list })

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title={t('nav.groups')} description={t('group.hint')} />
      <QueryState query={query} isEmpty={(d) => d.length === 0}>
        {(groups) => (
          <div className="grid gap-4 md:grid-cols-2">
            {groups.map((g) => (
              <Card key={g.id} className="gap-4 p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{g.name}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><Crown className="size-3.5 text-amber-600" />{g.leaderName}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"><Users className="size-3" />{g.members.length}</span>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">{t('group.rates')}</div>
                  {(Object.entries(g.rates) as [MachineType, number][]).map(([type, rate]) => {
                    const std = STANDARD_RATES[type]
                    return (
                      <div key={type} className="flex items-center gap-3 text-sm">
                        <MachineIcon type={type} />
                        <span className="flex-1">{t(`machine.${type}`)}</span>
                        <span className="text-xs text-muted-foreground line-through">{formatRupees(std.rate)}</span>
                        <span className="font-semibold text-green-700 tabular-nums">{formatRupees(rate)}/{std.unit === 'HOUR' ? t('unit.hr') : t('unit.acre')}</span>
                      </div>
                    )
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5 border-t pt-3">
                  {g.members.map((m) => <span key={m.id} className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">{m.name}</span>)}
                </div>
              </Card>
            ))}
          </div>
        )}
      </QueryState>
    </div>
  )
}
