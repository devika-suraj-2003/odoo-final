import { Construction } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { useT } from '@/i18n/I18nProvider'

export function Placeholder({ titleKey, title }: { titleKey?: string; title?: string }) {
  const { t } = useT()
  return (
    <>
      <PageHeader title={titleKey ? t(titleKey) : (title ?? '')} />
      <Card>
        <CardContent className="flex items-center gap-3 py-6 text-muted-foreground">
          <Construction className="size-5" />
          {t('common.comingSoon')}
        </CardContent>
      </Card>
    </>
  )
}
