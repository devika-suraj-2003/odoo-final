import { cn } from '@/lib/utils'

/** Farmer reliability score 0-100 from on-time payments and returns. Shown to staff only. */
export function ReliabilityBadge({ score }: { score: number }) {
  const cls = score >= 75 ? 'bg-green-50 text-green-700' : score >= 50 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'
  return <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums', cls)}>{score}</span>
}
