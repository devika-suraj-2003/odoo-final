// Offline mode for the operator's phone.
// Fields often have no signal. When the phone is offline, job actions are saved
// here (in localStorage) with the time they really happened, and sent in order
// as soon as the signal comes back.
import { useSyncExternalStore } from 'react'
import type { Id } from '@/types'
import type { Booking } from '@/types'

export type OutboxKind = 'start' | 'stuck' | 'finish' | 'diesel'

export interface OutboxItem {
  id: string
  kind: OutboxKind
  jobId?: Id
  /** Short text for the list, e.g. "#106 job started". */
  label: string
  body: Record<string, unknown>
  /** When the operator really did it, not when it was sent. */
  at: string
}

const OUTBOX_KEY = 'dharti.outbox'
const FORCE_KEY = 'dharti.forceOffline'
const JOBS_KEY = 'dharti.jobCache'
const CHANGE = 'dharti:outbox'

const read = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T
  } catch {
    return fallback
  }
}
const emit = () => window.dispatchEvent(new Event(CHANGE))

/** Demo switch: pretend there is no signal, so judges can see offline mode without turning off Wi-Fi. */
export const isForcedOffline = () => localStorage.getItem(FORCE_KEY) === '1'
export const isOffline = () => !navigator.onLine || isForcedOffline()

export function setForcedOffline(on: boolean) {
  if (on) localStorage.setItem(FORCE_KEY, '1')
  else localStorage.removeItem(FORCE_KEY)
  emit()
}

export const outboxItems = (): OutboxItem[] => read<OutboxItem[]>(OUTBOX_KEY, [])

export function addToOutbox(item: Omit<OutboxItem, 'id' | 'at'> & { at?: string }) {
  const full: OutboxItem = { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: item.at ?? new Date().toISOString() }
  localStorage.setItem(OUTBOX_KEY, JSON.stringify([...outboxItems(), full]))
  emit()
  return full
}

function removeFromOutbox(id: string) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(outboxItems().filter((i) => i.id !== id)))
  emit()
}

// ---- Saved copy of the operator's jobs, so the job list opens with no signal ----

export const cachedJobs = (): Booking[] => read<Booking[]>(JOBS_KEY, [])

export function cacheJobs(jobs: Booking[]) {
  const byId = new Map(cachedJobs().map((j) => [j.id, j]))
  for (const j of jobs) byId.set(j.id, j)
  localStorage.setItem(JOBS_KEY, JSON.stringify([...byId.values()]))
}

export function updateCachedJob(id: Id, patch: Partial<Booking>): Booking | undefined {
  const jobs = cachedJobs()
  const job = jobs.find((j) => j.id === id)
  if (!job) return undefined
  Object.assign(job, patch)
  localStorage.setItem(JOBS_KEY, JSON.stringify(jobs))
  return job
}

// ---- Sending ----

let sending = false

/**
 * Sends saved actions oldest first. Stops at the first network failure and keeps the rest.
 * An action the server rejects (for example a wrong OTP) is dropped and reported, so one bad
 * item never blocks the queue.
 */
export async function flushOutbox(send: (item: OutboxItem) => Promise<unknown>): Promise<{ sent: number; rejected: OutboxItem[] }> {
  if (sending || isOffline()) return { sent: 0, rejected: [] }
  sending = true
  let sent = 0
  const rejected: OutboxItem[] = []
  try {
    for (const item of outboxItems()) {
      try {
        await send(item)
        sent++
        removeFromOutbox(item.id)
      } catch (err) {
        const status = (err as { status?: number; response?: { status?: number } })?.status ?? (err as { response?: { status?: number } })?.response?.status
        if (status && status >= 400 && status < 500) {
          rejected.push(item)
          removeFromOutbox(item.id)
        } else break
      }
    }
  } finally {
    sending = false
  }
  return { sent, rejected }
}

// ---- React hook ----

const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGE, cb)
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(CHANGE, cb)
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
    window.removeEventListener('storage', cb)
  }
}

// useSyncExternalStore needs a stable value, so snapshot as a string and parse once per change.
const snapshot = () => `${isOffline() ? 1 : 0}|${isForcedOffline() ? 1 : 0}|${localStorage.getItem(OUTBOX_KEY) ?? '[]'}`

export function useOutbox() {
  const snap = useSyncExternalStore(subscribe, snapshot)
  const [offline, forced, raw] = [snap[0] === '1', snap[2] === '1', snap.slice(4)]
  let items: OutboxItem[] = []
  try { items = JSON.parse(raw) } catch { /* empty */ }
  return { offline, forced, items }
}
