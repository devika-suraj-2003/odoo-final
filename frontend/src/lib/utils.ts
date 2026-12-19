import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Ids are numbers in the demo data and strings (cuid) from the real API. Keeps whichever it is. */
export function toId(v: string | number | null | undefined): string | number | undefined {
  if (v === null || v === undefined || v === '' || v === 'none') return undefined
  return typeof v === 'number' || /^\d+$/.test(v) ? Number(v) : v
}

import { z } from 'zod'
/** Form field holding an id picked from a select: works for demo numbers and real string ids */
export const idField = (message: string) =>
  z.union([z.string(), z.number()]).refine((v) => v !== '' && v !== 0, message).transform((v) => toId(v)!)
