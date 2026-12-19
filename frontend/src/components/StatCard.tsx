import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

// Colours carry meaning: green = crops/bookings, amber = machines (tractor yellow), sky = water/tools, rose = money owed
const TONES = {
  green: 'bg-green-50 text-green-700',
  amber: 'bg-amber-50 text-amber-700',
  sky: 'bg-sky-50 text-sky-700',
  rose: 'bg-rose-50 text-rose-700',
} as const

export function StatCard({ label, value, icon: Icon, hint, tone = 'green' }: { label: string; value: string | number; icon: LucideIcon; hint?: string; tone?: keyof typeof TONES }) {
  return (
    <Card className="gap-0 p-5">
      <div className="flex items-start justify-between">
        <div className="text-sm text-muted-foreground">{label}</div>
        <span className={cn('grid size-8 place-items-center rounded-lg', TONES[tone])}>
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-1 text-[28px] leading-none font-semibold tracking-tight tabular-nums">{value}</div>
      {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  )
}
