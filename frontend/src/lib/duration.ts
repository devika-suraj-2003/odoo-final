type T = (key: string, vars?: Record<string, string>) => string

/** 95 → "1 h 35 min", 3000 → "2 days 2 h". Words come from dur.* in the language files. */
export function formatMinutes(minutes: number, t: T) {
  const m = Math.max(0, Math.round(minutes))
  const days = Math.floor(m / 1440)
  const hours = Math.floor((m % 1440) / 60)
  const mins = m % 60
  if (days) return [t('dur.days', { n: String(days) }), hours ? t('dur.h', { n: String(hours) }) : ''].filter(Boolean).join(' ')
  if (hours) return [t('dur.h', { n: String(hours) }), mins ? t('dur.min', { n: String(mins) }) : ''].filter(Boolean).join(' ')
  return t('dur.min', { n: String(mins) })
}
