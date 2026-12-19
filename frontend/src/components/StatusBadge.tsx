import { useT } from '@/i18n/I18nProvider'
import type { BookingStatus } from '@/types'
import { cn } from '@/lib/utils'

const STYLE: Record<BookingStatus, string> = {
  REQUESTED: 'bg-slate-100 text-slate-700',
  WAITING_RAIN: 'bg-sky-50 text-sky-700',
  CONFIRMED: 'bg-green-50 text-green-700',
  IN_PROGRESS: 'bg-amber-50 text-amber-700',
  DONE: 'bg-slate-100 text-slate-600',
  CANCELLED: 'bg-red-50 text-red-700',
}

export function StatusBadge({ status }: { status: BookingStatus }) {
  const { t } = useT()
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', STYLE[status])}>
      <span className="size-1.5 rounded-full bg-current" />
      {t(`status.${status}`)}
    </span>
  )
}
