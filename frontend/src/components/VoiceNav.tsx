import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Fuel, Hourglass, IndianRupee, Mic, Phone, Play, Wrench, X } from 'lucide-react'
import { api } from '@/api/api'
import { useT } from '@/i18n/I18nProvider'
import { getRecognizer, isBrave } from '@/lib/voice'
import { cn } from '@/lib/utils'

type Command = 'job' | 'stuck' | 'diesel' | 'breakdown' | 'pay' | 'call'

// Words an operator might say, in Hindi script, Hinglish or English.
const WORDS: [Command, RegExp][] = [
  ['diesel', /डीज़ल|डीजल|तेल|diesel|tel\b/i],
  ['breakdown', /खराब|ख़राब|टूट|ब्रेकडाउन|मिस्त्री|breakdown|kharab|repair/i],
  ['pay', /पैसे|पैसा|हिसाब|वेतन|तनख्वाह|pay|paisa|hisab|salary/i],
  ['stuck', /रुका|रुके|फँसा|फंसा|अटका|stuck|ruka|fansa/i],
  ['call', /फ़ोन|फोन|कॉल|call|phone/i],
  ['job', /काम|जॉब|शुरू|अगला|job|kaam|start|shuru|agla/i],
]

const ICON: Record<Command, typeof Fuel> = { job: Play, stuck: Hourglass, diesel: Fuel, breakdown: Wrench, pay: IndianRupee, call: Phone }

/** Big round mic in the middle of the operator's tab bar: say "डीज़ल" or "अगला काम" to jump there. */
export function VoiceNav({ inline = false }: { inline?: boolean }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [miss, setMiss] = useState(false)
  const rec = useRef<ReturnType<typeof getRecognizer>>(null)
  const canListen = !isBrave() && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)

  const run = async (cmd: Command) => {
    setOpen(false)
    if (cmd === 'diesel') return navigate('/op/diesel')
    if (cmd === 'breakdown') return navigate('/op/breakdown')
    if (cmd === 'pay') return navigate('/op/pay')
    // Job commands go to the job running now, else the next one
    const jobs = await api.op.jobs().catch(() => [])
    const job = jobs.find((j) => j.status === 'IN_PROGRESS') ?? jobs.find((j) => j.status === 'CONFIRMED')
    if (cmd === 'call' && job?.farmerPhone) { window.location.href = `tel:+91${job.farmerPhone}`; return }
    navigate(job ? `/op/jobs/${job.id}` : '/op/jobs')
  }

  const understand = (text: string) => {
    const hit = WORDS.find(([, re]) => re.test(text))
    if (hit) run(hit[0])
    else setMiss(true)
  }

  const listen = () => {
    const r = getRecognizer()
    if (!r) return
    rec.current = r
    let last = ''
    setHeard('')
    setMiss(false)
    r.onText((s, final) => { last = s; setHeard(s); if (final) understand(s) })
    r.onEnd(() => setListening(false))
    r.onError(() => { setListening(false); if (!last) setMiss(true) })
    setListening(true)
    r.start()
  }

  useEffect(() => { if (!open) rec.current?.stop() }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); if (canListen) listen() }}
        aria-label={t('vnav.open')}
        className={inline
          ? 'flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-white shadow-[0_6px_16px_-6px_rgb(21_128_61/.6)] transition-transform hover:brightness-110 active:scale-95'
          : 'absolute -top-7 left-1/2 grid size-16 -translate-x-1/2 place-items-center rounded-full bg-primary text-white shadow-[0_6px_16px_-4px_rgb(21_128_61/.5)] ring-4 ring-background transition-transform active:scale-95'}
      >
        <Mic className={inline ? 'size-4' : 'size-7'} />
        {inline && t('vnav.open')}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 lg:items-center" onClick={() => setOpen(false)}>
          <div className="page-in w-full max-w-[420px] rounded-t-3xl bg-background p-5 pb-8 lg:max-w-[520px] lg:rounded-3xl lg:p-7" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="font-deva text-xl font-semibold">{listening ? t('vnav.listening') : t('vnav.title')}</div>
                <div className="mt-1 min-h-6 font-deva text-base text-muted-foreground">
                  {heard ? `“${heard}”` : miss ? t('vnav.miss') : canListen ? t('vnav.hint') : t('vnav.tap')}
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t('common.close')} className="grid size-11 place-items-center rounded-full bg-muted"><X className="size-5" /></button>
            </div>

            {canListen && (
              <button type="button" onClick={listen} className={cn('mx-auto my-5 grid size-20 place-items-center rounded-full text-white transition-colors', listening ? 'bg-red-600' : 'bg-primary')} aria-label={t('vnav.again')}>
                <Mic className="size-9" />
              </button>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3">
              {(['job', 'stuck', 'diesel', 'breakdown', 'pay', 'call'] as Command[]).map((c) => {
                const Icon = ICON[c]
                return (
                  <button key={c} type="button" onClick={() => run(c)} className="flex h-16 items-center gap-3 rounded-2xl border border-black/[.05] bg-white px-4 text-left shadow-soft active:scale-[.98]">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-primary"><Icon className="size-5" /></span>
                    <span className="leading-tight">
                      <span className="block font-deva text-base font-semibold">{t(`vnav.say.${c}`)}</span>
                      <span className="block text-xs text-muted-foreground">{t(`vnav.cmd.${c}`)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
