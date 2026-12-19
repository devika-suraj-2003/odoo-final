/** Compact rain status: a thin bar that fills towards 100 mm, the soybean sowing threshold. */
export function RainGauge({ district, mm }: { district: string; mm: number }) {
  const pct = Math.min(100, mm)
  return (
    <div className="flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5" title={`${district}: ${mm} of 100 mm`}>
      <span className="text-xs text-muted-foreground">{district}</span>
      <div className="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
        <div className={mm >= 100 ? 'h-full bg-primary' : 'h-full bg-sky-500'} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium tabular-nums">{mm} mm</span>
    </div>
  )
}
