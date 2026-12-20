import { speechLang } from '@/i18n/languages'
// Hindi voice booking: turns a spoken sentence like
// "शिवराम पटेल, कल सुबह 7 बजे रोटावेटर" or "Shivram kal subah 7 baje rotavator"
// into booking form values. Works on Devanagari and Hinglish text.
import { addDays, format } from 'date-fns'
import type { Farmer, MachineType } from '@/types'

export interface VoiceResult {
  farmer?: Farmer
  phone?: string
  type?: MachineType
  date?: string // yyyy-MM-dd
  time?: string // HH:mm
  afterRain?: boolean
  /** What we understood, for the chips under the mic. */
  heard: { key: string; value: string }[]
}

// Rough Devanagari -> Latin, only good enough to compare names.
const CONS: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', च: 'c', छ: 'c', ज: 'j', झ: 'j', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n',
  त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l',
  व: 'v', श: 's', ष: 's', स: 's', ह: '', ड़: 'r', ढ़: 'r', क़: 'k', ख़: 'k', ग़: 'g', ज़: 'j', फ़: 'f',
}
const toLatin = (s: string) => [...s.normalize('NFC')].map((c) => CONS[c] ?? (/[\u0900-\u097F]/.test(c) ? '' : c)).join('')

/** Consonant skeleton so "प्रकाश", "Prakash" and "Parkash" all become "prks". */
export function skeleton(s: string) {
  return toLatin(s.toLowerCase())
    .replace(/ch/g, 'c').replace(/sh/g, 's').replace(/h/g, '')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/x/g, 'ks')
    .replace(/[^a-z]/g, '')
    .replace(/[aeiouy]/g, '')
    .replace(/(.)\1+/g, '$1')
}

const MACHINES: [MachineType, RegExp][] = [
  ['SEED_DRILL', /seed\s*drill|सीड|ड्रिल|बुवाई|बुआई|बोवनी|buvai|buai|bowni|sowing/i],
  ['HARVESTER', /harvester|हार्वेस्टर|हारवेस्टर|कटाई|katai|harvest/i],
  ['STRAW_REAPER', /straw|reaper|स्ट्रॉ|स्ट्रा|रीपर|भूसा|bhusa/i],
  // "just the tractor", "sirf tractor", "tractor without rotavator", "trolley": the tractor alone.
  ['TRACTOR', /(only|just|alone|sirf|bas|akela|kewal|keval|bina|without|सिर्फ|केवल|अकेला|बस|बिना)\W+(?:\w+\W+){0,2}?(tractor|ट्रैक्टर|ट्रेक्टर)|(tractor|ट्रैक्टर|ट्रेक्टर)\W+(?:\w+\W+){0,1}?(only|alone|akela|sirf|without|bina|सिर्फ|अकेला|बिना|ही)|trolley|ट्रॉली|ट्राली/i],
  ['TRACTOR_ROTAVATOR', /rota|रोटा|जुताई|jutai|tilling/i],
  // Plain "tractor" with no rotavator word is the tractor alone.
  ['TRACTOR', /tractor|ट्रैक्टर|ट्रेक्टर|ਟਰੈਕਟਰ/i],
]

const HINDI_NUM: Record<string, number> = {
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, baarah: 12,
}
const DEVA_DIGITS = '०१२३४५६७८९'

export function parseVoice(text: string, farmers: Farmer[], now = new Date()): VoiceResult {
  const raw = text.replace(/[०-९]/g, (d) => String(DEVA_DIGITS.indexOf(d)))
  const lower = raw.toLowerCase()
  const r: VoiceResult = { heard: [] }

  // Farmer: a phone number wins, otherwise the best name match.
  const digits = raw.replace(/\D/g, '')
  const phoneMatch = digits.match(/[6-9]\d{9}/)
  if (phoneMatch) {
    r.phone = phoneMatch[0]
    r.farmer = farmers.find((f) => f.phone === r.phone)
  } else {
    const words = lower.split(/[\s,.।]+/).filter(Boolean)
    let best: { f: Farmer; score: number } | null = null
    for (const f of farmers) {
      const parts = f.name.split(' ').map(skeleton).filter((p) => p.length >= 2)
      let score = 0
      for (const w of words) {
        const sw = skeleton(w)
        if (sw.length < 2) continue
        parts.forEach((p, i) => { if (p === sw) score += i === 0 ? 3 : 2 })
      }
      if (score > (best?.score ?? 0)) best = { f, score }
    }
    if (best) r.farmer = best.f
  }
  if (r.farmer) { r.phone = r.farmer.phone; r.heard.push({ key: 'farmer', value: r.farmer.name }) }
  else if (r.phone) r.heard.push({ key: 'phone', value: r.phone })

  for (const [type, re] of MACHINES) if (re.test(raw)) { r.type = type; break }
  if (r.type) r.heard.push({ key: 'machine', value: r.type })

  if (/बारिश|baarish|barish|rain|पानी गिर/i.test(raw)) {
    r.afterRain = true
    r.heard.push({ key: 'rain', value: '' })
    return r
  }

  // Day
  let day: Date | null = null
  if (/परसों|parson|parso/i.test(raw)) day = addDays(now, 2)
  else if (/कल|\bkal\b|tomorrow/i.test(raw)) day = addDays(now, 1)
  else if (/आज|\baaj\b|\baj\b|today/i.test(raw)) day = now
  if (day) { r.date = format(day, 'yyyy-MM-dd'); r.heard.push({ key: 'date', value: format(day, 'd MMM') }) }

  // Time: "7 बजे", "saat baje", "7:30", plus subah / dopahar / shaam
  let hour: number | null = null
  let minute = 0
  const clock = lower.match(/(\d{1,2})[:.](\d{2})/)
  const baje = lower.match(/(\d{1,2}|[\u0900-\u097f]+|[a-z]+)\s*(?:बजे|baje|bje|o'?clock)/)
  if (clock) { hour = Number(clock[1]); minute = Number(clock[2]) }
  else if (baje) hour = /^\d+$/.test(baje[1]) ? Number(baje[1]) : HINDI_NUM[baje[1]] ?? null
  if (/साढ़े|sadhe|saadhe/i.test(raw) && hour !== null) minute = 30
  const evening = /शाम|shaam|sham|evening/i.test(raw)
  const afternoon = /दोपहर|dopahar|dopehar|afternoon/i.test(raw)
  const morning = /सुबह|subah|subha|morning/i.test(raw)
  if (hour === null) hour = morning ? 6 : afternoon ? 13 : evening ? 16 : null
  else if ((evening || afternoon) && hour < 12) hour += 12
  if (hour !== null && hour <= 23) {
    r.time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    r.heard.push({ key: 'time', value: format(new Date(2000, 0, 1, hour, minute), 'h:mm a') })
    if (!r.date) r.date = format(addDays(now, 1), 'yyyy-MM-dd')
  }
  return r
}

/** Brave has the speech API but blocks Google's speech service, so it always fails there. */
export const isBrave = () => !!(navigator as unknown as { brave?: unknown }).brave

/** Chrome and Edge have speech-to-text; Brave and Firefox usually don't. */
export function getRecognizer(): { start: () => void; stop: () => void; onText: (cb: (text: string, final: boolean) => void) => void; onEnd: (cb: () => void) => void; onError: (cb: (code: string) => void) => void } | null {
  const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }
  const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition
  if (!Ctor) return null
  const rec = new Ctor()
  rec.lang = speechLang()
  rec.interimResults = true
  rec.continuous = false
  return {
    start: () => rec.start(),
    stop: () => rec.stop(),
    onText: (cb) => {
      rec.onresult = (e) => {
        let text = ''
        let final = false
        for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; if (e.results[i].isFinal) final = true }
        cb(text, final)
      }
    },
    onEnd: (cb) => { rec.onend = cb },
    onError: (cb) => { rec.onerror = (e) => cb(e?.error ?? 'unknown') },
  }
}

interface SpeechRec {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void
  onend: () => void
  onerror: (e: { error?: string }) => void
}
