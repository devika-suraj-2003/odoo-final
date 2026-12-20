import { USE_MOCK } from '@/api/api'
import { Badge } from '@/components/ui/badge'
import { useT } from '@/i18n/I18nProvider'

/** Shown in the top bar only when VITE_USE_MOCK=true, so nobody demos fake data by mistake. */
export function DemoBadge() {
  const { t } = useT()
  if (!USE_MOCK) return null
  return <Badge className="bg-amber-300 text-amber-950">{t('top.demoData')}</Badge>
}
