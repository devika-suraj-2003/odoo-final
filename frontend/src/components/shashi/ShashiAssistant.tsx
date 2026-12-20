import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarDays, Check, Ear, EarOff, Mic, MicOff, RotateCcw, Send, Volume2, VolumeX, X } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { toApiError } from '@/api/api'
import { farmerApi, farmerLoggedIn, type FarmerMe, type Quote } from '@/api/farmerApi'
import type { MachineType } from '@/types'
import { useAuth } from '@/auth/AuthContext'
import { useT } from '@/i18n/I18nProvider'
import { langInfo, type Lang } from '@/i18n/languages'
import { EMOTIONS, ShashiFace, type Emotion } from './ShashiFace'
import { audience, offlineReply, type Reply } from './shashiBrain'
import { istStart, NO, parseBookingText, wantsBooking, YES, type BookingAsk } from './shashiBooking'

const API_URL = import.meta.env.VITE_API_URL || '/api'
const MUTE_KEY = 'dharti.shashi.mute'
const PEEK_KEY = 'dharti.shashi.peeked'
// A new key, so an "off" saved by an older version does not keep Ramu deaf.
const WAKE_KEY = 'dharti.ramu.wake'
/** Male voices on Windows, Android, Mac and Chrome, so Ramu sounds like a man. */
const MALE_VOICE = /male|hemant|madhur|ravi|prabhat|rishi|aarav|kunal|arjun|google.*(hi-in|हिन्दी).*-b|ਪੁਰਸ਼|पुरुष/i
const MACHINES: MachineType[] = ['TRACTOR_ROTAVATOR', 'TRACTOR', 'SEED_DRILL', 'HARVESTER', 'STRAW_REAPER']
/**
 * "Hey Ramu" as browsers write it down in English, Hindi and Punjabi, with the usual mis-hearings
 * (raamu, ramoo, ram you, रामु, हे राम). A bare "Ram" only counts after "hey", so "Ram Ram" greetings do not wake him.
 */
const WAKE = /(?:(?:hey|hi|hay|hai|hello|he|ae|a|ok|okay|oye|हे|है|हाय|ए|अरे|ओ|ओए|ਹੇ|ਓ)[\s,]+(?:r+a+h?m+(?:u+|oo+|o+|ew|\s?you)?|रामू|रामु|राम|ਰਾਮੂ|ਰਾਮ)|\b(?:r+aa?h?m+(?:u+|oo+)|ram you)|रामू|रामु|राम ू|ਰਾਮੂ|ਰਾਮੁ)(?![a-z])/i

/** Screens Ramu may open, with the label shown on his button. The backend uses the same paths. */
const GO_LABELS: Record<string, string> = {
  '/kisan': 'kisan.tabHome',
  '/kisan/book': 'kisan.bookTitle',
  '/kisan/bookings': 'kisan.myBookings',
  '/kisan/profile': 'kisan.tabProfile',
  '/kisan/password': 'kisan.setPassword',
  '/dashboard': 'nav.dashboard',
  '/today': 'nav.today',
  '/requests': 'nav.requests',
  '/bookings/new': 'nav.newBooking',
  '/schedule': 'nav.schedule',
  '/queue/manage': 'nav.queue',
  '/queue': 'nav.queue',
  '/farmers': 'nav.farmers',
  '/rain': 'nav.rain',
  '/tools': 'nav.tools',
  '/khata': 'nav.billing',
  '/messages': 'nav.messages',
  '/machines': 'nav.machines',
  '/mechanic': 'nav.serviceBoard',
  '/parts': 'nav.parts',
  '/diesel': 'nav.diesel',
  '/emi': 'nav.emi',
  '/demand': 'nav.demand',
  '/village-map': 'nav.villageMap',
  '/payroll': 'nav.payroll',
  '/settings': 'nav.settings',
  '/op/jobs': 'nav.myJobs',
  '/op/diesel': 'nav.dieselFill',
  '/op/pay': 'nav.myPay',
  '/op/breakdown': 'nav.breakdown',
}

const SUGGEST: Record<ReturnType<typeof audience>, string[]> = {
  guest: ['signup', 'book', 'password', 'rain'],
  farmer: ['bookVoice', 'book', 'price', 'khata'],
  staff: ['voice', 'report', 'staff', 'rain'],
  operator: ['breakdown', 'diesel', 'pay', 'password'],
}

type Draft = BookingAsk & { fieldId?: string; start?: string | null }
type Chip = { label: string; patch: Partial<Draft> }
type Plan = { type: MachineType; fieldId: string; fieldName: string; start: string | null; quote: Quote }
type ShashiReply = Reply & { offline?: boolean; chips?: Chip[]; plan?: Plan }
type Msg = { id: number; role: 'user' | 'assistant'; text: string; emotion?: Emotion; go?: string; offline?: boolean; chips?: Chip[]; plan?: Plan; planState?: 'open' | 'done' | 'dropped' }

const speechCode = (lang: Lang) => (lang === 'en' ? 'en-IN' : langInfo(lang).speech)

type Recognizer = {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives?: number
  start: () => void
  stop: () => void
  abort?: () => void
  onresult: (e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void
  onend: () => void
  onstart?: () => void
  onerror: (e: { error?: string }) => void
}

/** Asks the backend first; with no key, no server or no internet, Ramu answers from his offline guide. */
async function ask(history: Msg[], lang: Lang, page: string, serverDown: { current: boolean }): Promise<Reply & { offline?: boolean }> {
  if (!serverDown.current) {
    const turns = history.slice(-12).map((m) => ({ role: m.role, content: m.text.slice(0, 1000) }))
    while (turns.length && turns[0].role !== 'user') turns.shift()
    try {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 25_000)
      const res = await fetch(`${API_URL}/assistant/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: turns, lang, page: page.slice(0, 80) }),
        signal: ctl.signal,
      })
      clearTimeout(timer)
      if (res.ok) {
        const data = (await res.json()) as Partial<Reply>
        if (data.text) {
          return {
            text: data.text,
            emotion: EMOTIONS.includes(data.emotion as Emotion) ? (data.emotion as Emotion) : 'neutral',
            go: data.go && GO_LABELS[data.go] ? data.go : undefined,
          }
        }
      } else if (res.status === 503 || res.status === 404 || res.status >= 500) {
        // No key or no backend: stop trying for this visit.
        serverDown.current = true
      }
    } catch {
      serverDown.current = true
    }
  }
  const question = [...history].reverse().find((m) => m.role === 'user')?.text ?? ''
  return { ...offlineReply(question, lang, page), offline: true }
}

/** Ramu helps farmers, operators, the mechanic and visitors. The owner and manager work without him. */
export function ShashiAssistant() {
  const { user } = useAuth()
  const page = useLocation().pathname
  if (audience(page) === 'staff' && (user?.role === 'OWNER' || user?.role === 'MANAGER')) return null
  return <RamuPanel />
}

function RamuPanel() {
  const { t, lang } = useT()
  const location = useLocation()
  const navigate = useNavigate()
  const page = location.pathname
  const who = audience(page)

  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<'intro' | 'chat'>('intro')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [typing, setTyping] = useState<{ id: number; shown: number } | null>(null)
  const [emotion, setEmotion] = useState<Emotion>('happy')
  const [speaking, setSpeaking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [listening, setListening] = useState(false)
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1')
  const [peek, setPeek] = useState(false)
  // On by default, like Siri. The ear button in the chat header turns it off.
  const [wake, setWake] = useState(() => localStorage.getItem(WAKE_KEY) !== '0')
  const [wakeState, setWakeState] = useState<'starting' | 'on' | 'blocked' | 'network' | 'unsupported'>('starting')
  const qc = useQueryClient()
  const draftRef = useRef<Draft | null>(null)
  const meRef = useRef<FarmerMe | null>(null)
  const listenAfterTalk = useRef(false)
  const tipShown = useRef(false)

  const msgsRef = useRef<Msg[]>([])
  const nextId = useRef(1)
  const serverDown = useRef(false)
  const recRef = useRef<Recognizer | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const calmTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  msgsRef.current = msgs

  const talking = speaking || typing !== null

  // A friendly "Ram Ram!" bubble once per visit, a few seconds after the page opens.
  useEffect(() => {
    if (sessionStorage.getItem(PEEK_KEY)) return
    const show = setTimeout(() => { setPeek(true); sessionStorage.setItem(PEEK_KEY, '1') }, 2500)
    const hide = setTimeout(() => setPeek(false), 9000)
    return () => { clearTimeout(show); clearTimeout(hide) }
  }, [])

  const stopSpeaking = useCallback(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setSpeaking(false)
  }, [])

  // Voices load late in Chrome and Edge, so keep the list fresh instead of reading it once.
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const warnedNoVoice = useRef(false)
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const load = () => { voicesRef.current = window.speechSynthesis.getVoices() }
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])

  const speak = useCallback(
    (text: string, tries = 0) => {
      if (muted || !('speechSynthesis' in window)) return
      const synth = window.speechSynthesis
      if (!voicesRef.current.length) voicesRef.current = synth.getVoices()
      // The voice list is still empty for a moment after the page opens: wait a little for it.
      if (!voicesRef.current.length && tries < 6) { setTimeout(() => speak(text, tries + 1), 250); return }
      synth.cancel()
      // The words decide the voice: Devanagari is read by a Hindi voice, Gurmukhi by Punjabi, Latin by Indian English.
      const code = /[\u0A00-\u0A7F]/.test(text) ? 'pa-IN' : /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN'
      const voices = voicesRef.current
      const same = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === code.toLowerCase())
      const near = voices.filter((v) => v.lang.toLowerCase().startsWith(code.slice(0, 2)))
      const male = (list: SpeechSynthesisVoice[]) => list.find((v) => MALE_VOICE.test(v.name))
      const voice = male(same) ?? male(near) ?? same[0] ?? near[0]
      if (!voice && code !== 'en-IN' && voices.length && !warnedNoVoice.current) {
        warnedNoVoice.current = true
        toast(t(code === 'pa-IN' ? 'shashi.noPunjabiVoice' : 'shashi.noHindiVoice'), { duration: 10000 })
      }
      const u = new SpeechSynthesisUtterance(text)
      u.lang = voice?.lang ?? code
      try { if (voice) u.voice = voice } catch { /* some browsers refuse a voice; the language alone still works */ }
      // A grandfather's voice: slow, low and deep. Natural online voices ignore pitch, so the slower pace carries it there.
      u.rate = 0.72
      u.pitch = 0.3
      u.onstart = () => setSpeaking(true)
      u.onend = () => setSpeaking(false)
      u.onerror = () => setSpeaking(false)
      // A voice problem must never break the chat.
      try { synth.speak(u) } catch { setSpeaking(false) }
    },
    [muted, t],
  )


  // Types Ramu's words out letter by letter while his mouth moves.
  useEffect(() => {
    if (!typing) return
    const msg = msgs.find((m) => m.id === typing.id)
    if (!msg) { setTyping(null); return }
    if (typing.shown >= msg.text.length) { setTyping(null); return }
    const step = Math.max(1, Math.ceil(msg.text.length / 110))
    const timer = setTimeout(() => setTyping({ id: typing.id, shown: typing.shown + step }), 26)
    return () => clearTimeout(timer)
  }, [typing, msgs])

  // After he finishes talking, strong feelings fade back to calm.
  useEffect(() => {
    clearTimeout(calmTimer.current)
    if (talking || busy || emotion === 'neutral' || emotion === 'happy') return
    calmTimer.current = setTimeout(() => setEmotion('neutral'), 7000)
    return () => clearTimeout(calmTimer.current)
  }, [talking, busy, emotion])

  // The intro ends a moment after the greeting is spoken.
  useEffect(() => {
    if (!open || phase !== 'intro' || talking || msgs.length === 0) return
    const timer = setTimeout(() => setPhase('chat'), 900)
    return () => clearTimeout(timer)
  }, [open, phase, talking, msgs.length])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, typing, busy, phase])

  useEffect(() => {
    if (open && phase === 'chat') inputRef.current?.focus({ preventScroll: true })
  }, [open, phase])

  const say = useCallback(
    (reply: ShashiReply) => {
      const id = nextId.current++
      setMsgs((m) => [
        ...m.map((x) => (x.planState === 'open' ? { ...x, planState: 'dropped' as const } : x)),
        { id, role: 'assistant', text: reply.text, emotion: reply.emotion, go: reply.go, offline: reply.offline, chips: reply.chips, plan: reply.plan, planState: reply.plan ? 'open' : undefined },
      ])
      setEmotion(reply.emotion)
      setTyping({ id, shown: 0 })
      speak(reply.text)
    },
    [speak],
  )

  // Switching the language mid-chat: Ramu says so in the new language, and every reply after that follows it.
  const lastLang = useRef(lang)
  useEffect(() => {
    if (lastLang.current === lang) return
    lastLang.current = lang
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setTyping(null)
    const all = msgsRef.current
    if (!all.length) return
    if (all.length === 1) {
      // Only the greeting so far: greet again in the new language.
      const greet = { ...all[0], text: t('shashi.greet') }
      setMsgs([greet])
      msgsRef.current = [greet]
      if (open) speak(greet.text)
      return
    }
    const note = t('shashi.langSwitched', { language: langInfo(lang).name })
    if (open) say({ text: note, emotion: 'happy' })
    else {
      const next = [...all, { id: nextId.current++, role: 'assistant' as const, text: note, emotion: 'happy' as Emotion }]
      setMsgs(next)
      msgsRef.current = next
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])

  const start = useCallback(() => {
    setOpen(true)
    setPeek(false)
    if (msgsRef.current.length === 0) {
      setPhase('intro')
      say({ text: t('shashi.greet'), emotion: 'happy' })
    }
  }, [say, t])

  const close = useCallback(() => {
    setOpen(false)
    stopSpeaking()
    recRef.current?.stop()
    setTyping(null)
  }, [stopSpeaking])

  const reset = () => {
    stopSpeaking()
    setMsgs([])
    msgsRef.current = []
    draftRef.current = null
    setTyping(null)
    setPhase('intro')
    say({ text: t('shashi.greet'), emotion: 'happy' })
  }

  const skipIntro = () => {
    stopSpeaking()
    setTyping(null)
    setPhase('chat')
  }

  const send = useCallback(
    async (text: string) => {
      const q = text.trim()
      if (!q || busy) return
      stopSpeaking()
      setTyping(null)
      setPhase('chat')
      setInput('')
      const history = [...msgsRef.current, { id: nextId.current++, role: 'user' as const, text: q }]
      setMsgs(history)
      msgsRef.current = history
      setBusy(true)
      setEmotion('thinking')
      const delay = new Promise((r) => setTimeout(r, 700))
      let reply: ShashiReply
      const open = [...history].reverse().find((m) => m.planState === 'open')
      if (open?.plan && YES.test(q)) {
        reply = (await Promise.all([confirmPlan(open.id, open.plan), delay]))[0]
      } else if (open?.plan && NO.test(q)) {
        draftRef.current = null
        setMsgs((m) => m.map((x) => (x.id === open.id ? { ...x, planState: 'dropped' } : x)))
        reply = { text: t('shashi.b.dropped'), emotion: 'neutral' }
      } else if (who !== 'staff' && who !== 'operator' && (draftRef.current || wantsBooking(q))) {
        const parsed = parseBookingText(q)
        const known = Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== undefined)) as Partial<Draft>
        if (draftRef.current && !Object.keys(known).length && !wantsBooking(q)) {
          // The farmer moved on to another question.
          draftRef.current = null
          reply = (await Promise.all([ask(history, lang, page, serverDown), delay]))[0]
        } else {
          const next: Draft = { ...(draftRef.current ?? {}), ...known }
          // A new day, time or machine needs a fresh free slot.
          if (known.time || known.date || (known.type && known.type !== draftRef.current?.type)) delete next.start
          reply = (await Promise.all([bookingStep(next), delay]))[0]
        }
      } else {
        reply = (await Promise.all([ask(history, lang, page, serverDown), delay]))[0]
      }
      setBusy(false)
      say(reply)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, lang, page, say, stopSpeaking, who],
  )

  const when = (start: string | null) => (start ? format(parseISO(start), 'EEEE d MMM, h:mm a') : t('kisan.rainWait'))

  /** One step of booking by chat: asks for whatever is missing, then shows the booking to confirm. */
  async function bookingStep(d: Draft): Promise<ShashiReply> {
    draftRef.current = d
    if (!farmerLoggedIn()) {
      draftRef.current = null
      return { text: t('shashi.b.login'), emotion: 'worried' }
    }
    try {
      if (!d.type) return { text: t('shashi.b.which'), emotion: 'thinking', chips: MACHINES.map((m) => ({ label: t(`machine.${m}`), patch: { type: m } })) }
      if (!meRef.current) meRef.current = await farmerApi.me()
      const fields = meRef.current.fields
      if (!fields.length) { draftRef.current = null; return { text: t('kisan.noFields'), emotion: 'sad' } }
      if (!d.fieldId) {
        if (fields.length === 1) d.fieldId = fields[0].id
        else return { text: t('shashi.b.field'), emotion: 'thinking', chips: fields.map((f) => ({ label: `${f.name} · ${f.acres} ${t('kisan.acres')}`, patch: { fieldId: f.id } })) }
      }
      if (!d.date) {
        return {
          text: t('shashi.b.day'),
          emotion: 'thinking',
          chips: [0, 1, 2].map((n) => ({
            label: n === 0 ? t('shashi.b.today') : n === 1 ? t('shashi.b.tomorrow') : format(addDays(new Date(), n), 'EEE d MMM'),
            patch: { date: format(addDays(new Date(), n), 'yyyy-MM-dd') },
          })),
        }
      }
      const quote = await farmerApi.quote(d.type, d.fieldId, d.date)
      const field = fields.find((f) => f.id === d.fieldId)!
      let start: string | null
      if (quote.waitsForRain) start = null
      else if (d.start !== undefined) start = d.start
      else if (d.time) start = istStart(d.date, d.time)
      else if (quote.slot) start = quote.slot.start
      else { draftRef.current = null; return { text: quote.noSlot ?? t('kisan.nothingFree'), emotion: 'sad' } }
      if (start && new Date(start) < new Date()) {
        return {
          text: t('shashi.b.past'),
          emotion: 'surprised',
          chips: quote.slot ? [{ label: t('shashi.b.bookAt', { when: when(quote.slot.start) }), patch: { start: quote.slot.start } }] : [],
        }
      }
      return {
        text: quote.waitsForRain ? t('shashi.b.confirmRain', { machine: t(`machine.${d.type}`) }) : t('shashi.b.confirm', { machine: t(`machine.${d.type}`), when: when(start) }),
        emotion: 'happy',
        plan: { type: d.type, fieldId: d.fieldId, fieldName: field.name, start, quote },
      }
    } catch (err) {
      draftRef.current = null
      const e = toApiError(err)
      if (e.status === 401) return { text: t('shashi.b.login'), emotion: 'worried' }
      return { text: friendlyError(e), emotion: 'sad', go: '/kisan/book' }
    }
  }

  async function confirmPlan(msgId: number, plan: Plan): Promise<ShashiReply> {
    setMsgs((m) => m.map((x) => (x.id === msgId ? { ...x, planState: 'done' } : x)))
    try {
      const [b] = await farmerApi.book(plan.type, plan.fieldId, plan.start)
      draftRef.current = null
      meRef.current = null
      void qc.invalidateQueries({ queryKey: ['kisan-bookings'] })
      void qc.invalidateQueries({ queryKey: ['kisan-me'] })
      return { text: t('shashi.b.done', { token: String(b?.token ?? ''), machine: t(`machine.${plan.type}`), when: when(b?.start ?? plan.start) }), emotion: 'laughing', go: '/kisan/bookings' }
    } catch (err) {
      const e = toApiError(err)
      const slot = plan.quote.slot
      if (e.status === 409 && slot && plan.start && slot.start !== plan.start && !/already/i.test(e.error)) {
        return { text: t('shashi.b.taken', { when: when(slot.start) }), emotion: 'worried', chips: [{ label: t('shashi.b.bookAt', { when: when(slot.start) }), patch: { start: slot.start } }] }
      }
      draftRef.current = null
      return { text: friendlyError(e), emotion: 'sad', go: '/kisan/book' }
    }
  }

  /** A clear reason a farmer can act on (taken, no rate, too late), never a raw "Validation failed" or server error. */
  function friendlyError(e: { status?: number; error: string }) {
    if (!e.status || e.status >= 500 || e.status === 400) return t('shashi.b.failed')
    return e.error
  }

  const pickChip = async (chip: Chip) => {
    if (busy) return
    stopSpeaking()
    setTyping(null)
    const history = [...msgsRef.current.map((m) => (m.chips ? { ...m, chips: undefined } : m)), { id: nextId.current++, role: 'user' as const, text: chip.label }]
    setMsgs(history)
    msgsRef.current = history
    setBusy(true)
    setEmotion('thinking')
    const [reply] = await Promise.all([bookingStep({ ...(draftRef.current ?? {}), ...chip.patch }), new Promise((r) => setTimeout(r, 500))])
    setBusy(false)
    say(reply)
  }

  const clickConfirm = async (m: Msg) => {
    if (!m.plan || busy) return
    stopSpeaking()
    setBusy(true)
    setEmotion('thinking')
    const reply = await confirmPlan(m.id, m.plan)
    setBusy(false)
    say(reply)
  }

  const dropPlan = (m: Msg) => {
    draftRef.current = null
    setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, planState: 'dropped' } : x)))
    say({ text: t('shashi.b.dropped'), emotion: 'neutral' })
  }

  const listen = () => {
    if (listening) { recRef.current?.stop(); return }
    const W = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer }
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition
    if (!Ctor) { toast(t('shashi.noMic')); return }
    stopSpeaking()
    const rec = new Ctor()
    rec.lang = speechCode(lang)
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = (e) => {
      let text = ''
      let final = false
      for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; if (e.results[i].isFinal) final = true }
      setInput(text)
      if (final) finalText = text
    }
    rec.onstart = () => {
      if (!wake && !tipShown.current && !localStorage.getItem(WAKE_KEY)) {
        tipShown.current = true
        toast(t('shashi.wakeTip'), { action: { label: t('shashi.wakeOn'), onClick: () => toggleWake(true) }, duration: 8000 })
      }
    }
    rec.onend = () => { setListening(false); if (finalText) void send(finalText) }
    rec.onerror = (e) => {
      setListening(false)
      if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') toast(t('shashi.micBlocked'))
    }
    recRef.current = rec
    setListening(true)
    setEmotion('surprised')
    try { rec.start() } catch { setListening(false) }
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    localStorage.setItem(MUTE_KEY, next ? '1' : '0')
    if (next) stopSpeaking()
  }

  function toggleWake(next = !wake) {
    setWake(next)
    localStorage.setItem(WAKE_KEY, next ? '1' : '0')
    if (next) toast.success(t('shashi.wakeReady'))
  }

  // "Hey Ramu": while the chat is closed, a quiet listener waits for his name, then he pops up and listens.
  useEffect(() => {
    if (!wake || open) return
    const W = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer }
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition
    // Brave and Firefox have no working speech service, so "Hey Ramu" cannot run there.
    if (!Ctor || (navigator as unknown as { brave?: unknown }).brave) {
      setWakeState('unsupported')
      if (!sessionStorage.getItem('dharti.shashi.noWake')) { sessionStorage.setItem('dharti.shashi.noWake', '1'); toast(t('shashi.wakeUnsupported'), { duration: 8000 }) }
      return
    }
    let stopped = false
    let running = false
    let blocked = false
    let restart: ReturnType<typeof setTimeout> | undefined
    const rec = new Ctor()
    rec.lang = speechCode(lang)
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 3
    const tryStart = () => {
      if (stopped || running || document.hidden) return
      try { rec.start() } catch { /* already running */ }
    }
    rec.onstart = () => { running = true; blocked = false; setWakeState('on') }
    rec.onresult = (e) => {
      for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
        const result = e.results[i]
        for (let k = 0; k < result.length; k++) {
          const said = result[k].transcript
          const hit = said.match(WAKE)
          if (!hit) continue
          // Wait for the end of the sentence when there is more after his name, so the question comes too.
          const rest = said.slice((hit.index ?? 0) + hit[0].length).replace(/^[\s,.!?।]+/, '')
          if (!result.isFinal && rest.length > 0) return
          stopped = true
          rec.abort?.()
          wakeUp(rest)
          return
        }
      }
    }
    rec.onend = () => {
      running = false
      if (!stopped && !blocked) restart = setTimeout(tryStart, 300)
    }
    rec.onerror = (e) => {
      if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
        // Browsers let a page use the mic only after the person allows it, and some only after a first tap.
        blocked = true
        setWakeState('blocked')
        if (!sessionStorage.getItem('dharti.shashi.micAsked')) { sessionStorage.setItem('dharti.shashi.micAsked', '1'); toast(t('shashi.micForWake'), { duration: 8000 }) }
      } else if (e?.error === 'network') {
        setWakeState('network')
      }
    }
    // A tap or key press retries a blocked mic, coming back to the tab restarts him, and a watchdog catches the rest.
    const onGesture = () => { if (blocked) { blocked = false; tryStart() } else if (!running) tryStart() }
    const onVisible = () => { if (!document.hidden) tryStart() }
    const watchdog = setInterval(() => { if (!running && !blocked) tryStart() }, 5000)
    window.addEventListener('pointerdown', onGesture)
    window.addEventListener('keydown', onGesture)
    document.addEventListener('visibilitychange', onVisible)
    tryStart()
    return () => {
      stopped = true
      clearTimeout(restart)
      clearInterval(watchdog)
      window.removeEventListener('pointerdown', onGesture)
      window.removeEventListener('keydown', onGesture)
      document.removeEventListener('visibilitychange', onVisible)
      if (rec.abort) rec.abort(); else rec.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wake, open, lang])

  function wakeUp(rest: string) {
    setOpen(true)
    setPeek(false)
    setPhase('chat')
    if (rest.length > 2) { void send(rest); return }
    listenAfterTalk.current = true
    say({ text: t('shashi.wakeHi'), emotion: 'happy' })
  }

  // After "Haan ji, boliye!" he starts listening by himself.
  useEffect(() => {
    if (!open || !listenAfterTalk.current || talking || busy) return
    listenAfterTalk.current = false
    const timer = setTimeout(() => listen(), 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, talking, busy])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  // Stop talking when the page changes language or route.
  useEffect(() => () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel() }, [])

  const textOf = (m: Msg) => (typing?.id === m.id ? m.text.slice(0, typing.shown) : m.text)
  const greeting = msgs[0]
  // Above the operator's bottom bar on phones and tablets; laptops have the sidebar instead.
  const lifted = page.startsWith('/op')
  const faceTalking = talking && !busy

  return (
    <div data-print-hide className="print:hidden">
      {!open && (
        <div className={`fixed right-4 z-[70] flex items-end gap-2 sm:right-6 ${lifted ? 'bottom-28 lg:bottom-6' : 'bottom-4 sm:bottom-6'}`}>
          {peek && (
            <button type="button" onClick={start} className="shashi-peek mb-3 max-w-[200px] rounded-2xl rounded-br-sm bg-white px-3.5 py-2 text-left text-sm font-medium text-stone-800 shadow-lg ring-1 ring-black/5">
              {t('shashi.peek')}
            </button>
          )}
          <button type="button" onClick={start} aria-label={t('shashi.open')} title={t('shashi.open')} className="shashi-fab group relative size-[68px] rounded-full shadow-[0_10px_28px_-8px_rgb(120_60_10/.55)] ring-[3px] ring-white transition-transform hover:scale-105 active:scale-95">
            <ShashiFace emotion={peek ? 'happy' : 'neutral'} talking={peek} className="size-full" title="Ramu" />
            {wake && wakeState !== 'unsupported' && (
              <span
                title={t(wakeState === 'on' ? 'shashi.wakeListening' : wakeState === 'blocked' ? 'shashi.wakeBlocked' : wakeState === 'network' ? 'shashi.wakeNetwork' : 'shashi.wakeStarting')}
                className={`absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full text-white ring-2 ring-white ${wakeState === 'on' ? 'shashi-ear-on bg-[#1f6b3d]' : wakeState === 'blocked' ? 'bg-amber-500' : 'bg-stone-400'}`}
              >
                {wakeState === 'blocked' ? <MicOff className="size-3" /> : <Ear className="size-3" />}
              </span>
            )}
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#1f6b3d] px-2 py-px text-[10px] font-semibold tracking-wide text-white shadow">{t('shashi.name')}</span>
          </button>
        </div>
      )}

      {open && (
        <section
          role="dialog"
          aria-labelledby="shashi-title"
          className={`shashi-panel fixed inset-x-2 bottom-2 z-[70] flex flex-col overflow-hidden rounded-3xl bg-[#fffdf7] shadow-[0_24px_60px_-12px_rgb(40_30_10/.45)] ring-1 ring-black/10 sm:inset-x-auto sm:right-6 sm:w-[384px] ${lifted ? 'sm:bottom-28 sm:h-[min(620px,calc(100dvh-8rem))] lg:bottom-6 lg:h-[min(620px,calc(100dvh-2rem))]' : 'sm:bottom-6 sm:h-[min(620px,calc(100dvh-2rem))]'} h-[min(620px,calc(100dvh-1rem))]`}
        >
          <header className="flex items-center gap-3 bg-gradient-to-r from-[#1b5e37] to-[#2c7a49] px-4 py-3 text-white">
            <div className={`shashi-head-slot shrink-0 transition-all duration-500 ${phase === 'chat' ? 'size-14 opacity-100' : 'size-0 opacity-0'}`}>
              <ShashiFace emotion={emotion} talking={faceTalking} className="size-full drop-shadow" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="shashi-title" className="flex items-center gap-1.5 text-base leading-tight font-semibold">
                {t('shashi.name')}
                <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px] font-bold tracking-wider">AI</span>
              </h2>
              <p className="truncate text-xs text-white/75">{busy ? t('shashi.thinking') : listening ? t('shashi.listening') : t('shashi.role')}</p>
            </div>
            <button type="button" onClick={() => toggleWake()} aria-pressed={wake} aria-label={wake ? t('shashi.wakeOff') : t('shashi.wakeOn')} title={wake ? t('shashi.wakeOff') : t('shashi.wakeOn')} className={`grid size-9 place-items-center rounded-full hover:bg-white/15 ${wake ? 'bg-white/20' : ''}`}>
              {wake ? <Ear className="size-5" /> : <EarOff className="size-5 opacity-80" />}
            </button>
            <button type="button" onClick={toggleMute} aria-label={muted ? t('shashi.unmute') : t('shashi.mute')} title={muted ? t('shashi.unmute') : t('shashi.mute')} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
              {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
            </button>
            <button type="button" onClick={reset} aria-label={t('shashi.reset')} title={t('shashi.reset')} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
              <RotateCcw className="size-[18px]" />
            </button>
            <button type="button" onClick={close} aria-label={t('shashi.close')} title={t('shashi.close')} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
              <X className="size-5" />
            </button>
          </header>

          {phase === 'intro' && greeting ? (
            <div className="shashi-intro relative flex flex-1 flex-col items-center justify-center gap-4 px-6 pb-6 text-center">
              <div className="shashi-intro-face size-40">
                <ShashiFace emotion={emotion} talking={faceTalking} className="size-full drop-shadow-xl" />
              </div>
              <div aria-live="polite" className="shashi-bubble-in relative min-h-[96px] rounded-2xl bg-white px-4 py-3 text-[15px] leading-relaxed text-stone-800 shadow-md ring-1 ring-black/5">
                <span aria-hidden className="absolute -top-2 left-1/2 size-4 -translate-x-1/2 rotate-45 bg-white ring-1 ring-black/5 [clip-path:polygon(0_0,100%_0,0_100%)]" />
                {textOf(greeting)}
                {typing?.id === greeting.id && <span className="shashi-caret" />}
              </div>
              <button type="button" onClick={skipIntro} className="text-sm font-medium text-[#1f6b3d] underline-offset-4 hover:underline">{t('shashi.skip')}</button>
            </div>
          ) : (
            <>
              <div ref={listRef} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto px-3 py-4">
                {msgs.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="shashi-msg-in flex justify-end">
                      <p className="max-w-[80%] rounded-2xl rounded-br-sm bg-[#1f6b3d] px-3.5 py-2 text-[15px] leading-snug text-white">{m.text}</p>
                    </div>
                  ) : (
                    <div key={m.id} className="shashi-msg-in flex items-end gap-2">
                      <ShashiFace emotion={m.emotion ?? 'neutral'} className="size-8 shrink-0" />
                      <div className="max-w-[80%] rounded-2xl rounded-bl-sm bg-white px-3.5 py-2 text-[15px] leading-snug text-stone-800 shadow-sm ring-1 ring-black/5">
                        <p>
                          {textOf(m)}
                          {typing?.id === m.id && <span className="shashi-caret" />}
                        </p>
                        {typing?.id !== m.id && m.plan && (
                          <div className="mt-2 space-y-1.5 rounded-xl bg-[#f4f9f5] p-3 text-[13px] text-stone-700 ring-1 ring-[#1f6b3d]/15">
                            <p className="text-[15px] font-semibold text-stone-900">{t(`machine.${m.plan.type}`)}</p>
                            <p>{m.plan.fieldName}</p>
                            <p className="flex items-center gap-1.5 font-medium text-stone-900"><CalendarDays className="size-4 text-[#1f6b3d]" />{when(m.plan.start)}</p>
                            <p>
                              ₹{m.plan.quote.rate.toLocaleString('en-IN')} / {t(m.plan.quote.unit === 'ACRE' ? 'kisan.acre' : 'kisan.hour')} · ≈ ₹{m.plan.quote.total.toLocaleString('en-IN')}
                            </p>
                            {m.planState === 'open' ? (
                              <div className="flex gap-2 pt-1">
                                <button type="button" disabled={busy} onClick={() => void clickConfirm(m)} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1f6b3d] font-semibold text-white hover:bg-[#185a33] disabled:opacity-50"><Check className="size-4" />{t('kisan.confirm')}</button>
                                <button type="button" onClick={() => dropPlan(m)} className="h-10 rounded-full px-3 font-medium text-stone-600 hover:bg-stone-200/60">{t('shashi.b.no')}</button>
                              </div>
                            ) : (
                              <p className="pt-1 text-[12px] font-medium text-stone-500">{m.planState === 'done' ? t('shashi.b.sent') : t('shashi.b.droppedShort')}</p>
                            )}
                          </div>
                        )}
                        {typing?.id !== m.id && m.chips && m.chips.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {m.chips.map((c) => (
                              <button key={c.label} type="button" disabled={busy} onClick={() => void pickChip(c)} className="rounded-full border border-[#1f6b3d]/25 bg-white px-3 py-1.5 text-[13px] font-medium text-[#1f6b3d] hover:bg-[#eef7f0] disabled:opacity-50">{c.label}</button>
                            ))}
                          </div>
                        )}
                        {typing?.id !== m.id && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            {m.go && (
                              <button type="button" onClick={() => { navigate(m.go!); if (window.innerWidth < 640) close() }} className="inline-flex items-center gap-1 rounded-full bg-[#e7f3ea] px-3 py-1 text-[13px] font-semibold text-[#1f6b3d] hover:bg-[#d6ecdc]">
                                {t('shashi.goTo', { page: t(GO_LABELS[m.go]) })}
                                <ArrowRight className="size-3.5" />
                              </button>
                            )}
                            <button type="button" onClick={() => speak(m.text)} aria-label={t('shashi.replay')} title={t('shashi.replay')} className="grid size-7 place-items-center rounded-full text-stone-500 hover:bg-stone-100 hover:text-stone-800">
                              <Volume2 className="size-4" />
                            </button>
                            {m.offline && <span className="text-[11px] text-stone-400">{t('shashi.offline')}</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                )}
                {busy && (
                  <div className="shashi-msg-in flex items-end gap-2">
                    <ShashiFace emotion="thinking" className="size-8 shrink-0" />
                    <div className="shashi-typing rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm ring-1 ring-black/5" aria-label={t('shashi.thinking')}>
                      <span /><span /><span />
                    </div>
                  </div>
                )}
                {msgs.length === 1 && !busy && typing === null && (
                  <div className="flex flex-wrap gap-2 pt-1 pl-10">
                    {SUGGEST[who].map((k) => (
                      <button key={k} type="button" onClick={() => void send(t(`shashi.s.${k}`))} className="rounded-full border border-[#1f6b3d]/25 bg-white px-3 py-1.5 text-[13px] font-medium text-[#1f6b3d] hover:bg-[#eef7f0]">
                        {t(`shashi.s.${k}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <form
                className="flex items-center gap-2 border-t border-black/[.06] bg-white/80 p-3"
                onSubmit={(e) => { e.preventDefault(); void send(input) }}
              >
                <button
                  type="button"
                  onClick={listen}
                  aria-label={listening ? t('shashi.stopMic') : t('shashi.mic')}
                  aria-pressed={listening}
                  title={listening ? t('shashi.stopMic') : t('shashi.mic')}
                  className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors ${listening ? 'shashi-listening bg-red-500 text-white' : 'bg-[#fdf0dc] text-[#b4560f] hover:bg-[#fbe3bf]'}`}
                >
                  <Mic className="size-5" />
                </button>
                <label htmlFor="shashi-input" className="sr-only">{t('shashi.placeholder')}</label>
                <input
                  id="shashi-input"
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  maxLength={500}
                  placeholder={listening ? t('shashi.listening') : t('shashi.placeholder')}
                  autoComplete="off"
                  className="h-11 min-w-0 flex-1 rounded-full border border-black/10 bg-white px-4 text-[15px] outline-none focus:border-[#1f6b3d] focus:ring-2 focus:ring-[#1f6b3d]/20"
                />
                <button type="submit" disabled={!input.trim() || busy} aria-label={t('shashi.send')} title={t('shashi.send')} className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1f6b3d] text-white transition-opacity hover:bg-[#185a33] disabled:opacity-40">
                  <Send className="size-5" />
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
  )
}
