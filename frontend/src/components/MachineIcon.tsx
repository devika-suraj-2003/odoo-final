import { Scissors, Sprout, Tractor, Truck, Wheat } from 'lucide-react'
import type { MachineType } from '@/types'
import { cn } from '@/lib/utils'

/** One icon and colour per machine type, used everywhere a machine appears. */
export const MACHINE_STYLE: Record<MachineType, { icon: typeof Tractor; cls: string }> = {
  TRACTOR_ROTAVATOR: { icon: Tractor, cls: 'bg-green-50 text-green-700 ring-green-200' },
  TRACTOR: { icon: Truck, cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  SEED_DRILL: { icon: Sprout, cls: 'bg-lime-50 text-lime-700 ring-lime-200' },
  HARVESTER: { icon: Wheat, cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  STRAW_REAPER: { icon: Scissors, cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
}

export function MachineIcon({ type, className }: { type: MachineType; className?: string }) {
  const { icon: Icon, cls } = MACHINE_STYLE[type]
  return (
    <span className={cn('grid size-7 shrink-0 place-items-center rounded-md ring-1 ring-inset', cls, className)}>
      <Icon className="size-3.5" />
    </span>
  )
}
