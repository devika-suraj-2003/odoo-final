import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Dharti mark: a sprout rising from three ploughed field rows, on a green tile.
 * Field rows = the land Dharti serves; sprout = the crop the machines help grow.
 * Hover the logo: the rows are ploughed, a seed drops, the stem rises and both leaves open (index.css, .dharti-logo).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('size-9 shrink-0', className)} aria-hidden>
      <defs><clipPath id="lg-tile"><rect width="40" height="40" rx="10" /></clipPath></defs>
      <rect width="40" height="40" rx="10" fill="#2e6f40" />
      <path className="lg-row lg-row1" d="M6 31c9-3.5 19-3.5 28 0" stroke="#bbf7d0" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path className="lg-row lg-row2" d="M8 26.5c8-3 16-3 24 0" stroke="#86efac" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {/* Tractor: drives across on hover and ploughs the rows, then leaves */}
      <g clipPath="url(#lg-tile)">
        <g className="lg-tractor">
          <rect x="1.6" y="18.6" width="4.4" height="4" rx="0.8" fill="#f4a259" />
          <rect x="2.4" y="19.4" width="2.8" height="2" rx="0.4" fill="#2e6f40" />
          <rect x="1.4" y="22.2" width="11" height="3.4" rx="1" fill="#c05800" />
          <rect x="9.8" y="19.6" width="0.9" height="2.8" fill="#fdfbd4" />
          <circle cx="4" cy="26" r="3.3" fill="#fdfbd4" />
          <circle cx="4" cy="26" r="1.2" fill="#253d2c" />
          <circle cx="11" cy="27.2" r="2" fill="#fdfbd4" />
          <circle cx="11" cy="27.2" r="0.7" fill="#253d2c" />
        </g>
      </g>
      {/* Seed: only seen while the sprout grows on hover */}
      <ellipse className="lg-seed" cx="20" cy="25" rx="2.4" ry="1.8" fill="#c05800" />
      <path className="lg-stem" d="M20 25V14" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path className="lg-leaf-l" d="M20 17c0-4.5-3.2-7-8-7 0 4.6 3.2 7 8 7Z" fill="#fff" />
      <path className="lg-leaf-r" d="M20 15c0-4 2.8-6.5 7.5-6.5 0 4.2-2.8 6.5-7.5 6.5Z" fill="#f4a259" />
    </svg>
  )
}

export function Logo({ light = false, subtitle, large = false }: { light?: boolean; subtitle?: string; large?: boolean }) {
  // Plays once when the logo first appears, then on every hover or tap.
  // Once started it always runs to the end, even if the pointer leaves; a new hover mid-way doesn't restart it.
  const [playing, setPlaying] = useState(true)
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setPlaying(false), 3400)
    return () => clearTimeout(t)
  }, [playing])
  const play = () => { if (!playing) setPlaying(true) }
  return (
    <div className={cn('dharti-logo flex cursor-default items-center gap-2.5', playing && 'is-playing')} onMouseEnter={play} onClick={play}>
      <LogoMark className={large ? 'size-12' : undefined} />
      <div className="leading-tight">
        <div className={cn('lg-word', large ? 'text-[26px] leading-none' : 'text-[17px] leading-tight', light ? 'text-white' : 'text-foreground')}>
          <span className="brand-word">Dharti</span> <span className={cn('brand-deva', large ? 'text-[20px]' : 'text-[14px]', light ? 'text-mint' : 'text-truffle')}>धरती</span>
        </div>
        <div className={cn(large ? 'mt-1 text-[13px]' : 'text-xs', light ? 'text-mint/60' : 'text-muted-foreground')}>{subtitle ?? 'Agri Rentals'}</div>
      </div>
    </div>
  )
}
