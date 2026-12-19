import type { Machine } from '@/types'

/** Engine hours left before the next service. null = machine has no engine (pulled implements). */
export function hoursToService(m: Machine): number | null {
  if (!m.serviceIntervalHours) return null
  return m.lastServiceAtHours + m.serviceIntervalHours - m.engineHours
}
export const SERVICE_SOON = 25
