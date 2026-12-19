import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { AlertCircle, Inbox } from 'lucide-react'
import { toApiError } from '@/api/api'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useT } from '@/i18n/I18nProvider'

/** Loading skeleton, error banner with retry, or empty state; renders children when data is ready. */
export function QueryState<T>({ query, isEmpty, children, rows = 4 }: { query: UseQueryResult<T>; isEmpty?: (d: T) => boolean; children: (data: T) => ReactNode; rows?: number }) {
  const { t } = useT()
  if (query.isPending)
    return (
      <div className="space-y-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    )
  if (query.isError)
    return (
      <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        <AlertCircle className="size-4 shrink-0" />
        <span className="flex-1">{t('common.loadError')} ({toApiError(query.error).error})</span>
        <Button size="sm" variant="outline" onClick={() => query.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    )
  if (isEmpty?.(query.data))
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
        <Inbox className="size-6" />
        {t('common.empty')}
      </div>
    )
  return <>{children(query.data)}</>
}
