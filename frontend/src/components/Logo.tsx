import { cn } from '@/lib/utils'

/**
 * Dharti mark: a sprout rising from three ploughed field rows, on a green tile.
 * Field rows = the land Dharti serves; sprout = the crop the machines help grow.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('size-9 shrink-0', className)} aria-hidden>
      <rect width="40" height="40" rx="10" fill="#16a34a" />
      <path d="M6 31c9-3.5 19-3.5 28 0" stroke="#bbf7d0" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M8 26.5c8-3 16-3 24 0" stroke="#86efac" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M20 25V14" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M20 17c0-4.5-3.2-7-8-7 0 4.6 3.2 7 8 7Z" fill="#fff" />
      <path d="M20 15c0-4 2.8-6.5 7.5-6.5 0 4.2-2.8 6.5-7.5 6.5Z" fill="#fde68a" />
    </svg>
  )
}

export function Logo({ light = false, subtitle }: { light?: boolean; subtitle?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-tight">
        <div className={cn('text-[15px] font-semibold tracking-tight', light ? 'text-white' : 'text-foreground')}>
          Dharti <span className={cn('font-deva text-xs font-medium', light ? 'text-green-200' : 'text-primary')}>धरती</span>
        </div>
        <div className={cn('text-xs', light ? 'text-green-100/70' : 'text-muted-foreground')}>{subtitle ?? 'Agri Rentals'}</div>
      </div>
    </div>
  )
}
