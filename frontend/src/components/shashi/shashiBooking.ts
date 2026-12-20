import { addDays, format, nextDay, type Day } from 'date-fns'
import { parseVoice } from '@/lib/voice'
import type { MachineType } from '@/types'

/** What a farmer asked Ramu to book, pieced together over one or more messages. */
export type BookingAsk = { type?: MachineType; date?: string; time?: string }

const BOOK_WORDS = /\bbook|booking|बुक|बुकिंग|chahiye|चाहिए|chaiye|lagwa|लगवा|bhej|भेज|मंगा|manga|ਬੁੱਕ|ਚਾਹੀਦਾ|need|want|send/i
const MACHINE_WORDS = /tractor|trolley|ट्रॉली|rota|seed\s*drill|drill|harvest|reaper|straw|ट्रैक्टर|ट्रेक्टर|रोटा|सीड|ड्रिल|हार्वेस्टर|हारवेस्टर|कटाई|रीपर|स्ट्रॉ|भूसा|बुवाई|जुताई|ਟਰੈਕਟਰ/i

const MONTHS: [RegExp, number][] = [
  [/jan|जनवरी/i, 0], [/feb|फ़रवरी|फरवरी/i, 1], [/mar(?!wari)|मार्च/i, 2], [/apr|अप्रैल/i, 3], [/may|मई/i, 4], [/jun|जून/i, 5],
  [/jul|जुलाई/i, 6], [/aug|अगस्त/i, 7], [/sep|सितंबर|सितम्बर/i, 8], [/oct|अक्टूबर|अक्तूबर/i, 9], [/nov|नवंबर|नवम्बर/i, 10], [/dec|दिसंबर|दिसम्बर/i, 11],
]
const WEEKDAYS: [RegExp, Day][] = [
  [/sunday|ravivar|रविवार|इतवार/i, 0], [/monday|somvar|सोमवार/i, 1], [/tuesday|mangal|मंगलवार/i, 2], [/wednesday|budh|बुधवार/i, 3],
  [/thursday|guru|गुरुवार|वीरवार/i, 4], [/friday|shukra|शुक्रवार/i, 5], [/saturday|shani|शनिवार/i, 6],
]

/** "25 December", "25 dec", "25/12", "25 तारीख", "Monday", plus everything parseVoice knows (kal, parson, 7 baje). */
export function parseBookingText(text: string, now = new Date()): BookingAsk {
  const v = parseVoice(text, [], now)
  const ask: BookingAsk = { type: v.type, date: v.date, time: v.time }
  const raw = text.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))

  // "9 am", "4:30 pm", "at 7" (parseVoice knows "7 baje" and "subah").
  const ampm = raw.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/i)
  const at = raw.match(/\b(?:at|by)\s+(\d{1,2})(?:[:.](\d{2}))?\b(?!\s*(?:st|nd|rd|th|\/|-|tarikh|तारीख))/i)
  const hm = ampm ?? at
  if (hm) {
    let hour = Number(hm[1])
    const pm = ampm ? /p/i.test(ampm[3]) : hour >= 1 && hour <= 5 // "at 3" on a farm means the afternoon
    if (pm && hour < 12) hour += 12
    if (ampm && /a/i.test(ampm[3]) && hour === 12) hour = 0
    if (hour <= 23) {
      ask.time = `${String(hour).padStart(2, '0')}:${hm[2] ?? '00'}`
      if (!ask.date) ask.date = format(addDays(now, 1), 'yyyy-MM-dd')
    }
  }

  // A plain date beats the "tomorrow" parseVoice adds when only a time was said.
  const slash = raw.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/)
  const dayMonth = raw.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?([a-z\u0900-\u097f]{3,})/i)
  const tarikh = raw.match(/\b(\d{1,2})\s*(?:tarikh|tareekh|तारीख|तारिख|date)/i)
  let day: Date | null = null
  if (slash) day = new Date(now.getFullYear(), Number(slash[2]) - 1, Number(slash[1]))
  else if (dayMonth && MONTHS.some(([re]) => re.test(dayMonth[2]))) {
    const month = MONTHS.find(([re]) => re.test(dayMonth[2]))![1]
    day = new Date(now.getFullYear(), month, Number(dayMonth[1]))
  } else if (tarikh) {
    day = new Date(now.getFullYear(), now.getMonth(), Number(tarikh[1]))
    if (day < new Date(now.getFullYear(), now.getMonth(), now.getDate())) day.setMonth(day.getMonth() + 1)
  } else {
    const wd = WEEKDAYS.find(([re]) => re.test(raw))
    if (wd) day = nextDay(now, wd[1])
  }
  if (day && !Number.isNaN(day.getTime())) {
    if (day < addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), 0)) day.setFullYear(day.getFullYear() + 1)
    ask.date = format(day, 'yyyy-MM-dd')
  }
  return ask
}

/** True when the message is about booking a machine, not a question about how booking works. */
export function wantsBooking(text: string) {
  if (/how|kaise|कैसे|kya hai|क्या है|ਕਿਵੇਂ|price|rate|दाम|कितना/i.test(text)) return false
  return BOOK_WORDS.test(text) && (MACHINE_WORDS.test(text) || /\b(kal|aaj|parso|tomorrow|today)\b|कल|आज|परसों/i.test(text))
    || (MACHINE_WORDS.test(text) && /\d|कल|आज|परसों|kal|aaj|tomorrow|today|baje|बजे/i.test(text))
}

export const YES = /^(yes|yeah|yep|ok|okay|confirm|sure|haan|han|ha|haa|ji|ji haan|kar do|kardo|book karo|पक्का|हाँ|हां|हा|जी|जी हाँ|ठीक है|कर दो|ਹਾਂ)(?![a-z])/i
export const NO = /^(no|nope|cancel|stop|nahi|nahin|mat|रहने दो|नहीं|नही|मत|रद्द|ਨਹੀਂ)(?![a-z])/i

/** The start time in India for a day and an "HH:mm" time. */
export const istStart = (date: string, time: string) => `${date}T${time}:00+05:30`
