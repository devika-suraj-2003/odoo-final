import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import { BookOpenText, CalendarCheck, IndianRupee, PlusCircle, Sprout, UsersRound } from 'lucide-react'
import { farmerApi } from '@/api/farmerApi'
import { MachineIcon } from '@/components/MachineIcon'
import { PageHeader } from '@/components/PageHeader'
import { StatCard } from '@/components/StatCard'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'
import { formatRupees } from '@/lib/units'

const OPEN = ['REQUESTED', 'WAITING_RAIN', 'CONFIRMED', 'IN_PROGRESS']

export function KisanHome() {
  const { t } = useT()
  const me = useQuery({ queryKey: ['kisan-me'], queryFn: farmerApi.me })
  const bookings = useQuery({ queryKey: ['kisan-bookings'], queryFn: farmerApi.bookings })
  const upcoming = (bookings.data ?? []).filter((b) => OPEN.includes(b.status)).sort((a, b) => (a.start ?? '9').localeCompare(b.start ?? '9'))
  const doneCount = (bookings.data ?? []).filter((b) => b.status === 'DONE').length
  const m = me.data

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader title={t('kisan.hello', { name: m?.name ?? '' })} description={m ? `${m.village.name} · ${t('kisan.fieldsCount', { n: String(m.fields.length) })}` : undefined} />
        <Button asChild size="lg" className="h-12 px-6 text-base"><Link to="/kisan/book"><PlusCircle className="size-5" /> {t('kisan.bookCta')}</Link></Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('kisan.upcoming')} value={upcoming.length} icon={CalendarCheck} tone="green" hint={upcoming[0]?.start ? format(parseISO(upcoming[0].start), 'EEE d MMM, h:mm a') : undefined} />
        <StatCard label={t('kisan.due')} value={formatRupees(Math.max(0, m?.balance ?? 0))} icon={IndianRupee} tone="rose" />
        <StatCard label={t('kisan.jobsDone')} value={doneCount} icon={Sprout} tone="amber" />
        <StatCard label={t('kisan.group')} value={m?.group?.name ?? '-'} icon={UsersRound} tone="sky" hint={m?.group ? t('kisan.groupHint') : t('kisan.noGroup')} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="gap-0 p-0">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="font-semibold">{t('kisan.upcomingTitle')}</h2>
            <Link to="/kisan/bookings" className="text-sm text-primary hover:underline">{t('kisan.seeAll')}</Link>
          </div>
          {upcoming.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">{bookings.isLoading ? '…' : t('kisan.noUpcoming')}</p>}
          {upcoming.slice(0, 5).map((b) => (
            <div key={b.id} className="flex items-center gap-4 border-b px-5 py-4 last:border-0">
              <MachineIcon type={b.machineType} className="size-10" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{t(`machine.${b.machineType}`)} <span className="text-muted-foreground">· #{b.token}</span></div>
                <div className="text-sm text-muted-foreground">{b.fieldName} · {b.villageName}</div>
                {b.tokenPosition != null && <div className="text-xs font-medium text-amber-700">{t('kisan.inLine', { n: String(b.tokenPosition) })}</div>}
              </div>
              <div className="text-right text-sm">
                <div className="font-medium">{b.start ? format(parseISO(b.start), 'EEE d MMM, h:mm a') : t('kisan.noTimeYet')}</div>
                <div className="mt-1"><StatusBadge status={b.status} /></div>
              </div>
            </div>
          ))}
        </Card>

        <div className="space-y-6">
          {m && (
            <Card className="gap-3 p-5">
              <div className="text-sm text-muted-foreground">{t('kisan.due')}</div>
              <div className={m.balance > 0 ? 'text-3xl font-semibold text-rose-700' : 'text-3xl font-semibold text-green-700'}>{formatRupees(Math.max(0, m.balance))}</div>
              <Button asChild variant="outline"><a href={`/f/${m.passbookToken}`} target="_blank" rel="noreferrer"><BookOpenText /> {t('kisan.khata')}</a></Button>
            </Card>
          )}
          {m && (
            <Card className="gap-3 p-5">
              <h2 className="flex items-center gap-2 font-semibold"><Sprout className="size-4 text-green-700" /> {t('kisan.myFields')}</h2>
              {m.fields.map((f) => (
                <div key={f.id} className="flex justify-between gap-2 text-sm">
                  <span>{f.name} · {f.villageName}</span>
                  <span className="text-muted-foreground">{f.acres} {t('kisan.acres')} · {f.crop === 'OTHER' && f.cropName ? f.cropName : t(`crop.${f.crop}`)}</span>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
