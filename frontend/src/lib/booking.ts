import { format } from 'date-fns'
import type { MachineType, Unit } from '@/types'

/** Seed drill and straw reaper are pulled by a tractor, so both must be free. */
export const NEEDS_TRACTOR: MachineType[] = ['SEED_DRILL', 'STRAW_REAPER']
/** Rough work speed, used to block the right length of time on the schedule. */
export const HOURS_PER_ACRE: Record<MachineType, number> = { TRACTOR_ROTAVATOR: 1, SEED_DRILL: 0.75, HARVESTER: 1, STRAW_REAPER: 0.75 }
/** Gap kept between two jobs for the machine to drive to the next village. */
export const TRAVEL_MINUTES = 30
export const RAIN_THRESHOLD_MM = 100

export const workHours = (type: MachineType, unit: Unit, qty: number) => (unit === 'HOUR' ? qty : qty * HOURS_PER_ACRE[type])

const MACHINE_HI: Record<MachineType, string> = { TRACTOR_ROTAVATOR: 'ट्रैक्टर-रोटावेटर', SEED_DRILL: 'सीड ड्रिल', HARVESTER: 'हार्वेस्टर', STRAW_REAPER: 'स्ट्रॉ रीपर' }
const MACHINE_EN: Record<MachineType, string> = { TRACTOR_ROTAVATOR: 'tractor with rotavator', SEED_DRILL: 'seed drill', HARVESTER: 'harvester', STRAW_REAPER: 'straw reaper' }

function timeHi(d: Date) {
  const h = d.getHours()
  const part = h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 19 ? 'शाम' : 'रात'
  return `${part} ${format(d, 'h:mm')} बजे`
}

/** The SMS / WhatsApp text the farmer gets after a booking, in their language. */
export function bookingMessage(o: { lang: 'hi' | 'en'; name: string; type: MachineType; village?: string; token: number; start?: string | null }) {
  const first = o.name.split(' ')[0]
  if (o.lang === 'en')
    return o.start
      ? `Ram Ram ${first} ji, your ${MACHINE_EN[o.type]} will reach ${o.village ?? 'your field'} on ${format(new Date(o.start), 'd MMM, h:mm a')}. Token #${o.token}. - Dharti Agri Rentals`
      : `Ram Ram ${first} ji, your booking is saved. Your ${MACHINE_EN[o.type]} will come once ${RAIN_THRESHOLD_MM} mm rain is reached. Token #${o.token}. - Dharti Agri Rentals`
  return o.start
    ? `राम राम ${first} जी, आपका ${MACHINE_HI[o.type]} ${format(new Date(o.start), 'd/M')} को ${timeHi(new Date(o.start))} ${o.village ?? 'खेत'} पहुँचेगा। टोकन #${o.token}। - धरती कृषि सेवा`
    : `राम राम ${first} जी, आपकी बुकिंग दर्ज है। ${RAIN_THRESHOLD_MM} मिमी बारिश होते ही आपका ${MACHINE_HI[o.type]} आएगा। टोकन #${o.token}। - धरती कृषि सेवा`
}

export const whatsappLink = (phone: string, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`
